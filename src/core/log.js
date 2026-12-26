// Keep model diagnostics in the development console only.
export const logger = {
  child(scope) {
    const log = (level) => (message, detail) => {
      if (import.meta.env?.DEV) console[level]('[' + scope + '] ' + message, detail);
    };
    return { warn: log('warn'), info: log('info') };
  },
};
