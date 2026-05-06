"use strict";

const fs = require("fs");
const path = require("path");
const { getConfig } = require("./config");
const { logInfo, logWarn } = require("./utils");

let cacheStore = null;

const memoryKey = (scope, key) => {
    return `${scope.uploader || ""}\u0000${scope.uploaderConfigKey || ""}\u0000${key}`;
};

const getDefaultCacheDir = (ctx) => {
    const candidates = [
        ctx.baseDir,
        ctx.configPath && path.dirname(ctx.configPath),
        ctx.argv && ctx.argv[0] && path.dirname(ctx.argv[0]),
        process.env.PICGO_PATH,
        process.cwd(),
    ].filter(Boolean);

    return path.join(candidates[0], "picgo-plugin-unique");
};

const resolveCacheJsonPath = (ctx, config) => {
    if (config.cacheJsonPath) {
        return path.resolve(config.cacheJsonPath);
    }
    return path.join(getDefaultCacheDir(ctx), "cache.json");
};

const normalizeCacheItem = (item) => {
    return {
        imgUrl: item.imgUrl || item.url,
        url: item.url || item.imgUrl,
        cachedAt: item.cachedAt || Date.now(),
    };
};

const serializeRows = (memory) => {
    return Array.from(memory.entries()).map((entry) => {
        const parts = entry[0].split("\u0000");
        return {
            uploader: parts[0] || "",
            uploaderConfigKey: parts[1] || "",
            key: parts[2],
            url: entry[1].url || entry[1].imgUrl,
            cachedAt: entry[1].cachedAt || Date.now(),
        };
    });
};

const isValidRow = (row) => {
    return (
        row &&
        typeof row === "object" &&
        Object.prototype.hasOwnProperty.call(row, "uploaderConfigKey") &&
        typeof row.key === "string" &&
        row.key.length > 0 &&
        typeof row.url === "string" &&
        row.url.length > 0
    );
};

const createJsonStore = (ctx, jsonPath) => {
    const memory = new Map();

    const persist = () => {
        if (!jsonPath || jsonPath === ":memory:") {
            return;
        }
        fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
        fs.writeFileSync(jsonPath, JSON.stringify(serializeRows(memory)));
    };

    if (jsonPath && jsonPath !== ":memory:" && fs.existsSync(jsonPath)) {
        try {
            const rows = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
            if (Array.isArray(rows) && rows.every(isValidRow)) {
                rows.forEach((row) => {
                    memory.set(memoryKey(row, row.key), normalizeCacheItem(row));
                });
            } else {
                memory.clear();
                persist();
            }
        } catch (error) {
            memory.clear();
            logWarn(
                ctx,
                `[unique] Failed to load JSON cache, starting with empty cache: ${error.message}`,
            );
        }
    }

    return {
        jsonPath,
        memory,
        ready: Promise.resolve(),
        get: async (scope, key) => memory.get(memoryKey(scope, key)),
        set: async (scope, key, item) => {
            memory.set(memoryKey(scope, key), normalizeCacheItem(item));
            persist();
        },
        prune: async (maxEntries) => {
            if (!maxEntries || memory.size <= maxEntries) {
                return;
            }
            const keysToDelete = Array.from(memory.entries())
                .sort(
                    (left, right) =>
                        (left[1].cachedAt || 0) - (right[1].cachedAt || 0),
                )
                .slice(0, memory.size - maxEntries)
                .map((entry) => entry[0]);
            keysToDelete.forEach((key) => memory.delete(key));
            persist();
        },
        clear: async () => {
            memory.clear();
            persist();
        },
    };
};

const getCacheStore = (ctx) => {
    const config = getConfig(ctx);
    const jsonPath = resolveCacheJsonPath(ctx, config);
    if (!cacheStore || cacheStore.jsonPath !== jsonPath) {
        cacheStore = createJsonStore(ctx, jsonPath);
        logInfo(
            ctx,
            `[unique] Loaded ${cacheStore.memory.size} cache entrie(s) from ${cacheStore.jsonPath}.`,
        );
    }
    return cacheStore;
};

module.exports = {
    createJsonStore,
    getCacheStore,
    resolveCacheJsonPath,
};
