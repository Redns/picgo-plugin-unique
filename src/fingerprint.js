"use strict";

const { UPLOADER_ID } = require("./constants");

const getImageBuffer = (image) => {
    if (Buffer.isBuffer(image.buffer)) {
        return image.buffer;
    }
    if (
        image.buffer &&
        image.buffer.type === "Buffer" &&
        Array.isArray(image.buffer.data)
    ) {
        return Buffer.from(image.buffer.data);
    }
    if (typeof image.base64Image === "string") {
        const payload = image.base64Image.includes(",")
            ? image.base64Image.slice(image.base64Image.indexOf(",") + 1)
            : image.base64Image;
        return Buffer.from(payload, "base64");
    }
    return null;
};

const loadHashWasm = () => {
    try {
        return require("hash-wasm");
    } catch (error) {
        throw new Error(
            `[unique] hash-wasm is required for xxHash3-128 cache keys. Please run npm install in the plugin directory. ${error.message}`,
        );
    }
};

const makeXxHash3_128Fingerprint = async (image) => {
    const buffer = getImageBuffer(image) || Buffer.alloc(0);
    const hashWasm = loadHashWasm();

    if (typeof hashWasm.xxhash128 === "function") {
        return hashWasm.xxhash128(buffer);
    }
    if (typeof hashWasm.createXXHash128 === "function") {
        const hasher = await hashWasm.createXXHash128();
        hasher.init();
        hasher.update(buffer);
        return hasher.digest();
    }
    throw new Error(
        "[unique] Installed hash-wasm does not expose xxhash128/createXXHash128.",
    );
};

const makeFingerprint = async (image, config) => {
    return makeXxHash3_128Fingerprint(image);
};

const makeCacheScope = (config) => {
    const targetConfigScope =
        config.targetConfigName || config.targetConfigScope || "";
    return {
        uploader: config.scopeByUploader ? config.targetUploader || "" : "",
        uploaderConfigKey:
            config.scopeByUploader && config.strictCacheByUploaderConfig
                ? String(targetConfigScope || "")
                : "",
    };
};

const makeCacheKey = async (image, config) => {
    return makeFingerprint(image, config);
};

const getCachedOutput = (image, cacheItem) => {
    return Object.assign({}, image, {
        imgUrl: cacheItem.imgUrl,
        url: cacheItem.url || cacheItem.imgUrl,
        type: UPLOADER_ID,
        fromUniqueCache: true,
    });
};

const makeCacheItem = (result) => {
    return {
        imgUrl: result.imgUrl,
        url: result.url || result.imgUrl,
        cachedAt: Date.now(),
    };
};

module.exports = {
    getCachedOutput,
    getImageBuffer,
    makeCacheItem,
    makeCacheKey,
    makeCacheScope,
    makeFingerprint,
    makeXxHash3_128Fingerprint,
};
