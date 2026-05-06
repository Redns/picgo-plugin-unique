"use strict";

const { CONFIG_PATH, DEFAULT_CONFIG, UPLOADER_ID } = require("./constants");
const { getCacheStore } = require("./cache");
const { getConfig, setPluginConfig } = require("./config");
const {
    beforeUploadHandle,
    handle,
    toggleRuntimeDisabled,
} = require("./uploader");
const { listUploaders } = require("./picgo");
const { logInfo, notify } = require("./utils");

const pluginConfig = (ctx) => {
    const uploaders = listUploaders(ctx);
    const uploaderChoices = uploaders.length > 0 ? uploaders : [""];

    return [
        {
            name: "targetUploader",
            type: uploaders.length > 0 ? "list" : "input",
            required: true,
            message: "真正执行上传的 Uploader",
            choices: uploaderChoices,
            default:
                ctx.getConfig(`${CONFIG_PATH}.targetUploader`) ||
                uploaderChoices[0] ||
                "",
        },
        {
            name: "targetConfigName",
            type: "input",
            required: false,
            message: "目标 Uploader 配置名（留空使用当前首选配置）",
            default: ctx.getConfig(`${CONFIG_PATH}.targetConfigName`) || "",
        },
        {
            name: "cacheCheckStage",
            type: "list",
            required: true,
            message: "缓存检查时机",
            choices: [
                {
                    name: "Transformer-beforeUpload",
                    value: "beforeUpload",
                },
                {
                    name: "beforeUpload-Uploader",
                    value: "beforeUploader",
                },
            ],
            default: getConfig(ctx).cacheCheckStage,
        },
        {
            name: "scopeByUploader",
            type: "confirm",
            required: true,
            message: "缓存是否按目标 Uploader 隔离",
            default: ctx.getConfig(`${CONFIG_PATH}.scopeByUploader`) !== false,
        },
        {
            name: "strictCacheByUploaderConfig",
            type: "confirm",
            required: true,
            message: "缓存是否严格按目标 Uploader 的不同配置隔离",
            default:
                ctx.getConfig(`${CONFIG_PATH}.strictCacheByUploaderConfig`) !==
                false,
        },
        {
            name: "maxCacheEntries",
            type: "input",
            required: true,
            message: "最多保留多少条缓存记录（0 表示不限制）",
            default:
                ctx.getConfig(`${CONFIG_PATH}.maxCacheEntries`) ||
                DEFAULT_CONFIG.maxCacheEntries,
        },
        {
            name: "cacheJsonPath",
            type: "input",
            required: false,
            message: "JSON 缓存文件路径（留空使用默认位置）",
            default: ctx.getConfig(`${CONFIG_PATH}.cacheJsonPath`) || "",
        },
    ];
};

const commands = () => {
    return [
        {
            label: "临时启用/关闭图片去重",
            name: "toggleDedupe",
            key:
                process.platform === "darwin"
                    ? "Command+Shift+D"
                    : "Ctrl+Shift+D",
            async handle(ctx) {
                const disabled = toggleRuntimeDisabled();
                const stateText = disabled ? "已临时关闭" : "已恢复启用";
                notify(ctx, "PicGo Unique", `图片去重${stateText}`);
                logInfo(
                    ctx,
                    `[unique] Deduplication ${disabled ? "disabled" : "enabled"} by shortcut.`,
                );
            },
        },
    ];
};

const guiMenu = () => {
    return [
        {
            label: "清空去重缓存",
            async handle(ctx) {
                await getCacheStore(ctx).clear();
                notify(ctx, "PicGo Unique", "去重缓存已清空");
            },
        },
        {
            label: "临时启用/关闭去重",
            async handle(ctx) {
                const disabled = toggleRuntimeDisabled();
                notify(
                    ctx,
                    "PicGo Unique",
                    disabled ? "去重已临时关闭" : "去重已恢复启用",
                );
            },
        },
    ];
};

module.exports = (ctx) => {
    const register = () => {
        ctx.helper.uploader.register(UPLOADER_ID, {
            name: "Unique / 图片去重",
            handle,
            config: pluginConfig,
        });
        ctx.helper.beforeUploadPlugins.register(UPLOADER_ID, {
            handle: beforeUploadHandle,
            config: pluginConfig,
        });

        const currentConfig = ctx.getConfig(CONFIG_PATH);
        if (!currentConfig) {
            setPluginConfig(ctx, DEFAULT_CONFIG);
        } else if (currentConfig.cache) {
            setPluginConfig(ctx, { cache: undefined });
        }

        getCacheStore(ctx);
    };

    return {
        uploader: UPLOADER_ID,
        beforeUploadPlugins: UPLOADER_ID,
        register,
        config: pluginConfig,
        commands,
        guiMenu,
    };
};

module.exports._private = Object.assign(
    {
        getConfig,
        pluginConfig,
    },
    require("./cache"),
    require("./fingerprint"),
    require("./picgo"),
    require("./uploader"),
);
