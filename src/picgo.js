"use strict";

const { UPLOADER_ID } = require("./constants");
const { clonePlain, getPathValue, setPathValue } = require("./utils");

const getPluginMap = (helper) => {
    if (!helper) {
        return null;
    }
    return (
        helper.plugins ||
        helper._plugins ||
        helper.pluginMap ||
        helper.list ||
        helper.store ||
        helper.items ||
        helper.map ||
        null
    );
};

const getPluginById = (helper, id) => {
    if (!helper || !id) {
        return null;
    }

    const methodNames = [
        "get",
        "getPlugin",
        "getPluginByName",
        "getPluginById",
    ];
    for (const methodName of methodNames) {
        if (typeof helper[methodName] === "function") {
            const plugin = helper[methodName](id);
            if (plugin) {
                return plugin;
            }
        }
    }

    const map = getPluginMap(helper);
    if (map) {
        if (typeof map.get === "function") {
            return map.get(id);
        }
        return map[id];
    }

    return null;
};

const getUploaderById = (ctx, id) =>
    getPluginById(ctx.helper && ctx.helper.uploader, id);

const getBeforeUploadPluginById = (ctx, id) =>
    getPluginById(ctx.helper && ctx.helper.beforeUploadPlugins, id);

const getAfterUploadPluginById = (ctx, id) =>
    getPluginById(ctx.helper && ctx.helper.afterUploadPlugins, id);

const listUploaders = (ctx) => {
    const uploader = ctx.helper && ctx.helper.uploader;
    const ids = [];

    if (uploader) {
        const methodNames = ["getIdList", "getNameList", "getList"];
        for (const methodName of methodNames) {
            if (typeof uploader[methodName] === "function") {
                const result = uploader[methodName]();
                if (Array.isArray(result)) {
                    ids.push(...result);
                    break;
                }
            }
        }
    }

    const map = getPluginMap(uploader);
    if (ids.length === 0 && map) {
        if (typeof map.keys === "function") {
            ids.push(...Array.from(map.keys()));
        } else {
            ids.push(...Object.keys(map));
        }
    }

    return Array.from(new Set(ids.map(String)))
        .filter((id) => id && id !== UPLOADER_ID)
        .sort();
};

const getTargetUploaderConfig = (ctx, config) => {
    if (
        ctx.uploaderConfig &&
        config.targetConfigName &&
        typeof ctx.uploaderConfig.getConfigList === "function"
    ) {
        const expected = config.targetConfigName.toLowerCase();
        const matched = (
            ctx.uploaderConfig.getConfigList(config.targetUploader) || []
        ).find((item) => {
            return (
                String(item._configName || "")
                    .trim()
                    .toLowerCase() === expected ||
                String(item._id || "")
                    .trim()
                    .toLowerCase() === expected
            );
        });
        if (matched) {
            return matched;
        }
    }

    if (
        ctx.uploaderConfig &&
        !config.targetConfigName &&
        typeof ctx.uploaderConfig.getActiveConfig === "function"
    ) {
        const activeConfig = ctx.uploaderConfig.getActiveConfig(
            config.targetUploader,
        );
        if (activeConfig) {
            return activeConfig;
        }
    }

    const uploaderBucket = ctx.getConfig(`uploader.${config.targetUploader}`);
    const configList =
        uploaderBucket && Array.isArray(uploaderBucket.configList)
            ? uploaderBucket.configList
            : [];

    if (configList.length === 0) {
        return ctx.getConfig(`picBed.${config.targetUploader}`);
    }

    if (config.targetConfigName) {
        const expected = config.targetConfigName.toLowerCase();
        const matched = configList.find((item) => {
            return (
                String(item._configName || "")
                    .trim()
                    .toLowerCase() === expected ||
                String(item._id || "")
                    .trim()
                    .toLowerCase() === expected
            );
        });
        return matched || ctx.getConfig(`picBed.${config.targetUploader}`);
    }

    const active = configList.find(
        (item) => item._id === uploaderBucket.defaultId,
    );
    return (
        active ||
        configList[0] ||
        ctx.getConfig(`picBed.${config.targetUploader}`)
    );
};

const stripUploaderConfigMeta = (config) => {
    if (!config || typeof config !== "object") {
        return config;
    }
    const result = Object.assign({}, config);
    delete result._id;
    delete result._configName;
    delete result._createdAt;
    delete result._updatedAt;
    return result;
};

const withTemporaryUploaderConfig = async (ctx, config, task) => {
    const targetUploader = config.targetUploader;
    const originalGetConfig = ctx.getConfig;
    const originalUploaderConfig = ctx.uploaderConfig;
    const allConfig = clonePlain(originalGetConfig.call(ctx)) || {};
    const rawTargetConfig = getTargetUploaderConfig(ctx, config);
    const targetConfig = stripUploaderConfigMeta(rawTargetConfig);
    const targetConfigWithMeta = clonePlain(rawTargetConfig);

    setPathValue(allConfig, "picBed.uploader", targetUploader);
    setPathValue(allConfig, "picBed.current", targetUploader);
    if (targetConfig) {
        setPathValue(allConfig, `picBed.${targetUploader}`, targetConfig);
    }
    if (targetConfigWithMeta) {
        setPathValue(
            allConfig,
            `uploader.${targetUploader}.defaultId`,
            targetConfigWithMeta._id || "unique-runtime",
        );
        setPathValue(allConfig, `uploader.${targetUploader}.configList`, [
            targetConfigWithMeta,
        ]);
    }

    ctx.getConfig = (queryPath) => getPathValue(allConfig, queryPath);
    if (originalUploaderConfig) {
        ctx.uploaderConfig = Object.create(originalUploaderConfig);
        ctx.uploaderConfig.getActiveConfig = (type) => {
            if (!type || type === targetUploader) {
                return targetConfig || rawTargetConfig;
            }
            return typeof originalUploaderConfig.getActiveConfig === "function"
                ? originalUploaderConfig.getActiveConfig(type)
                : undefined;
        };
        ctx.uploaderConfig.getConfigList = (type) => {
            if (!type || type === targetUploader) {
                return targetConfigWithMeta ? [targetConfigWithMeta] : [];
            }
            return typeof originalUploaderConfig.getConfigList === "function"
                ? originalUploaderConfig.getConfigList(type)
                : [];
        };
    }

    try {
        return await task();
    } finally {
        ctx.getConfig = originalGetConfig;
        ctx.uploaderConfig = originalUploaderConfig;
    }
};

module.exports = {
    getAfterUploadPluginById,
    getBeforeUploadPluginById,
    getTargetUploaderConfig,
    getUploaderById,
    listUploaders,
    withTemporaryUploaderConfig,
};
