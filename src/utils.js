"use strict";

const toBool = (value) => value === true || value === "true";

const toInt = (value, fallback) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const clonePlain = (value) => {
    if (!value || typeof value !== "object") {
        return value;
    }
    if (Array.isArray(value)) {
        return value.map(clonePlain);
    }
    return Object.keys(value).reduce((result, key) => {
        result[key] = clonePlain(value[key]);
        return result;
    }, {});
};

const getPathValue = (source, queryPath) => {
    if (!queryPath) {
        return source;
    }
    return String(queryPath)
        .split(".")
        .reduce((current, key) => {
            return current && current[key];
        }, source);
};

const setPathValue = (source, queryPath, value) => {
    const parts = String(queryPath).split(".");
    let current = source;
    parts.slice(0, -1).forEach((part) => {
        current[part] = current[part] || {};
        current = current[part];
    });
    current[parts[parts.length - 1]] = value;
};

const logInfo = (ctx, message) => {
    if (ctx.log && typeof ctx.log.info === "function") {
        ctx.log.info(message);
    }
};

const logWarn = (ctx, message) => {
    if (ctx.log && typeof ctx.log.warn === "function") {
        ctx.log.warn(message);
    }
};

const notify = (ctx, title, body) => {
    if (typeof ctx.emit === "function") {
        ctx.emit("notification", { title, body, text: "" });
    }
};

module.exports = {
    toBool,
    toInt,
    clonePlain,
    getPathValue,
    setPathValue,
    logInfo,
    logWarn,
    notify,
};
