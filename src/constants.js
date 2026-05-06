"use strict";

const UPLOADER_ID = "unique";
const CONFIG_PATH = `picBed.${UPLOADER_ID}`;
const DEFAULT_CONFIG = {
    targetUploader: "",
    targetConfigName: "",
    cacheCheckStage: "beforeUpload",
    scopeByUploader: true,
    strictCacheByUploaderConfig: true,
    maxCacheEntries: 5000,
    cacheJsonPath: "",
};

module.exports = {
    UPLOADER_ID,
    CONFIG_PATH,
    DEFAULT_CONFIG,
};
