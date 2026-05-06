"use strict";

const { CONFIG_PATH, DEFAULT_CONFIG, UPLOADER_ID } = require("./constants");
const { clonePlain, toBool, toInt } = require("./utils");

const getConfig = (ctx) => {
    const rawConfig = ctx.getConfig(CONFIG_PATH) || {};
    const config = Object.assign({}, DEFAULT_CONFIG, rawConfig);
    config.targetConfigName = String(config.targetConfigName || "").trim();
    if (!["beforeUpload", "beforeUploader"].includes(config.cacheCheckStage)) {
        config.cacheCheckStage = DEFAULT_CONFIG.cacheCheckStage;
    }
    config.maxCacheEntries = Math.max(
        0,
        toInt(config.maxCacheEntries, DEFAULT_CONFIG.maxCacheEntries),
    );
    config.scopeByUploader =
        config.scopeByUploader === undefined
            ? true
            : toBool(config.scopeByUploader);
    config.strictCacheByUploaderConfig =
        config.strictCacheByUploaderConfig === undefined
            ? true
            : toBool(config.strictCacheByUploaderConfig);
    return config;
};

const setPluginConfig = (ctx, nextConfig) => {
    const allConfig = clonePlain(ctx.getConfig && ctx.getConfig()) || {};
    allConfig.picBed = allConfig.picBed || {};
    const current = ctx.getConfig(CONFIG_PATH) || {};
    const normalized = Object.assign({}, current, nextConfig);
    delete normalized.cache;
    Object.keys(normalized).forEach((key) => {
        if (normalized[key] === undefined) {
            delete normalized[key];
        }
    });
    allConfig.picBed[UPLOADER_ID] = normalized;

    if (typeof ctx.saveConfig === "function") {
        ctx.saveConfig(allConfig);
    } else {
        ctx.setConfig({ picBed: allConfig.picBed });
    }
};

module.exports = {
    getConfig,
    setPluginConfig,
};
