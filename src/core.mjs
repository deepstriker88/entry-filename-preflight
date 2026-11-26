const entryName = /^[a-zA-Z0-9_-]+$/;
const fileSegment = /^[a-zA-Z0-9_.-]+$/;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function findCollisions(config, portable) {
  if (!isObject(config) || !isObject(config.entry) || !isObject(config.output)) {
    throw new Error('Expected an object with entry and output objects.');
  }
  const entries = Object.entries(config.entry);
  if (!entries.length || entries.length > 256 ||
      entries.some(([name, source]) => !entryName.test(name) || typeof source !== 'string' || !source.trim())) {
    throw new Error('Expected 1–256 named entries, each with a nonempty string source.');
  }
  const template = config.output.filename;
  if (typeof template !== 'string' || template.length > 256 ||
      !template.replaceAll('[name]', 'x').split('/').every(
        (part) => fileSegment.test(part) && part !== '.' && part !== '..'
      )) {
    throw new Error('Expected a relative output.filename with ASCII path segments and optional [name] tokens.');
  }

  const groups = new Map();
  for (const [name] of entries) {
    const filename = template.replaceAll('[name]', name);
    if (portable && filename.split('/').some((part) => part.endsWith('.') ||
        /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) {
      throw new Error('Expanded filename is not portable to Windows.');
    }
    const key = portable ? filename.toLowerCase() : filename;
    if (!groups.has(key)) groups.set(key, { filename, entries: [] });
    groups.get(key).entries.push(name);
  }
  return [...groups.values()].filter(({ entries }) => entries.length > 1);
}
