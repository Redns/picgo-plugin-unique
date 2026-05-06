"use strict";

const { UPLOADER_ID } = require("./constants");
const { getConfig } = require("./config");
const { getCacheStore } = require("./cache");
const {
    getCachedOutput,
    makeCacheItem,
    makeCacheKey,
    makeCacheScope,
} = require("./fingerprint");
const {
    getBeforeUploadPluginById,
    getAfterUploadPluginById,
    getTargetUploaderConfig,
    getUploaderById,
    withTemporaryUploaderConfig,
} = require("./picgo");
const { logInfo } = require("./utils");

let runtimeDisabled = false;

const setOutputType = (ctx, type) => {
    if (!Array.isArray(ctx.output)) {
        return;
    }
    ctx.output = ctx.output.map((item) => Object.assign({}, item, { type }));
};

const runTargetAfterUpload = async (ctx, config) => {
    const afterUploadPlugin = getAfterUploadPluginById(
        ctx,
        config.targetUploader,
    );
    if (!afterUploadPlugin || typeof afterUploadPlugin.handle !== "function") {
        return;
    }

    setOutputType(ctx, config.targetUploader);
    await withTemporaryUploaderConfig(ctx, config, () =>
        afterUploadPlugin.handle(ctx),
    );
    setOutputType(ctx, UPLOADER_ID);
};

const runTargetBeforeUpload = async (ctx, config) => {
    const beforeUploadPlugin = getBeforeUploadPluginById(
        ctx,
        config.targetUploader,
    );
    if (
        !beforeUploadPlugin ||
        typeof beforeUploadPlugin.handle !== "function"
    ) {
        return;
    }

    setOutputType(ctx, config.targetUploader);
    await withTemporaryUploaderConfig(ctx, config, () =>
        beforeUploadPlugin.handle(ctx),
    );
    setOutputType(ctx, UPLOADER_ID);
};

const uploadWithTarget = async (ctx, config, targetUploader) => {
    const result = await withTemporaryUploaderConfig(ctx, config, () =>
        targetUploader.handle(ctx),
    );
    if (result && Array.isArray(result.output)) {
        ctx.output = result.output;
    }

    await runTargetAfterUpload(ctx, config);
    return result || ctx;
};

const attachTargetConfigScope = (ctx, config) => {
    const targetConfig = getTargetUploaderConfig(ctx, config);
    const targetConfigScope =
        targetConfig && (targetConfig._id || targetConfig._configName);
    if (!targetConfigScope) {
        return config;
    }
    return Object.assign({}, config, {
        targetConfigScope: String(targetConfigScope),
    });
};

const releaseImageBuffer = (image) => {
    if (!image || typeof image !== "object") {
        return;
    }
    delete image.buffer;
    delete image.base64Image;
};

const isUniqueCurrentUploader = (ctx) => {
    return (
        ctx.getConfig("picBed.current") === UPLOADER_ID ||
        ctx.getConfig("picBed.uploader") === UPLOADER_ID
    );
};

const prepareConfig = (ctx) => {
    let config = getConfig(ctx);

    if (!config.targetUploader || config.targetUploader === UPLOADER_ID) {
        throw new Error(
            "[unique] Please set a real target uploader for picgo-plugin-unique.",
        );
    }

    const targetUploader = getUploaderById(ctx, config.targetUploader);
    if (!targetUploader || typeof targetUploader.handle !== "function") {
        throw new Error(
            `[unique] Target uploader "${config.targetUploader}" is not available.`,
        );
    }

    config = attachTargetConfigScope(ctx, config);
    return { config, targetUploader };
};

const checkCache = async (ctx, config, output) => {
    const store = getCacheStore(ctx);
    const cacheScope = makeCacheScope(config);
    const cached = [];
    const pending = [];
    const pendingMeta = [];

    for (let index = 0; index < output.length; index += 1) {
        const image = output[index];
        const key = await makeCacheKey(image, config);
        const cacheItem = await store.get(cacheScope, key);
        if (cacheItem && cacheItem.imgUrl) {
            const cachedOutput = getCachedOutput(image, cacheItem);
            releaseImageBuffer(image);
            releaseImageBuffer(cachedOutput);
            cached.push({ index, output: cachedOutput });
        } else {
            pendingMeta.push({ index, key });
            pending.push(image);
        }
    }

    return {
        cacheScope,
        cached,
        pending,
        pendingMeta,
    };
};

const mergeOutputs = (cached, pendingMeta, uploaded) => {
    const finalOutput = [];
    cached.forEach((item) => {
        finalOutput[item.index] = item.output;
    });
    uploaded.forEach((item, pendingIndex) => {
        const meta = pendingMeta[pendingIndex];
        if (meta) {
            finalOutput[meta.index] = item;
        }
    });
    return finalOutput.filter(Boolean);
};

const beforeUploadHandle = async (ctx) => {
    if (!isUniqueCurrentUploader(ctx) || runtimeDisabled) {
        return ctx;
    }

    const { config } = prepareConfig(ctx);
    if (config.cacheCheckStage !== "beforeUpload") {
        return ctx;
    }

    const output = Array.isArray(ctx.output) ? ctx.output : [];
    const cacheState = await checkCache(ctx, config, output);
    ctx.output = cacheState.pending;
    ctx.__uniqueCacheState = Object.assign({}, cacheState, {
        stage: "beforeUpload",
        config,
    });

    if (cacheState.cached.length > 0) {
        logInfo(
            ctx,
            `[unique] Reused ${cacheState.cached.length} cached image(s) before beforeUpload.`,
        );
    }

    return ctx;
};

const handle = async (ctx) => {
    const { config, targetUploader } = prepareConfig(ctx);

    if (runtimeDisabled) {
        logInfo(ctx, "[unique] Deduplication is temporarily disabled.");
        await runTargetBeforeUpload(ctx, config);
        return uploadWithTarget(ctx, config, targetUploader);
    }

    let cacheState = ctx.__uniqueCacheState;
    delete ctx.__uniqueCacheState;

    if (!cacheState || cacheState.stage !== "beforeUpload") {
        await runTargetBeforeUpload(ctx, config);
        cacheState = await checkCache(
            ctx,
            config,
            Array.isArray(ctx.output) ? ctx.output : [],
        );
        ctx.output = cacheState.pending;
    }

    if (cacheState.pending.length === 0) {
        ctx.output = mergeOutputs(cacheState.cached, [], []);
        logInfo(
            ctx,
            `[unique] All ${cacheState.cached.length} image(s) were found in cache; skipped beforeUpload/uploader/afterUpload.`,
        );
        return ctx;
    }

    if (cacheState.stage === "beforeUpload") {
        await runTargetBeforeUpload(ctx, config);
    }

    await uploadWithTarget(ctx, config, targetUploader);

    const uploaded = Array.isArray(ctx.output)
        ? ctx.output
        : cacheState.pending;
    const store = getCacheStore(ctx);
    for (let pendingIndex = 0; pendingIndex < uploaded.length; pendingIndex += 1) {
        const result = uploaded[pendingIndex];
        const meta = cacheState.pendingMeta[pendingIndex];
        if (!meta) {
            continue;
        }
        if (result && result.imgUrl) {
            await store.set(
                cacheState.cacheScope,
                meta.key,
                makeCacheItem(result),
            );
        }
    }

    await store.prune(config.maxCacheEntries);
    ctx.output = mergeOutputs(
        cacheState.cached,
        cacheState.pendingMeta,
        uploaded,
    );
    logInfo(
        ctx,
        `[unique] Reused ${cacheState.cached.length} cached image(s), uploaded ${cacheState.pending.length} new image(s).`,
    );
    return ctx;
};

const toggleRuntimeDisabled = () => {
    runtimeDisabled = !runtimeDisabled;
    return runtimeDisabled;
};

module.exports = {
    beforeUploadHandle,
    handle,
    runTargetBeforeUpload,
    runTargetAfterUpload,
    toggleRuntimeDisabled,
};
