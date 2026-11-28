import { registerHooks } from 'node:module';

// Node 24 strips TS types but needs explicit extensions and JSON attributes.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (error.code !== 'ERR_MODULE_NOT_FOUND' || !specifier.startsWith('.')) throw error;
      return next(specifier + '.ts', context);
    }
  },
  load(url, context, next) {
    if (url.endsWith('.json') && !context.importAttributes?.type) {
      return next(url, { ...context, importAttributes: { type: 'json' } });
    }
    return next(url, context);
  },
});
