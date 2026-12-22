
import { cast, ReceiveType, resolveReceiveType } from '@runtyped/type';
import { parse } from 'toml';
import { readFile } from 'node:fs/promises';

export const readTOMLConfigFile = async <E extends object>(path: string, __type_E?: ReceiveType<E>): Promise<E> => {
  __type_E = resolveReceiveType(__type_E);
  const data = parse(await readFile(path, 'utf-8'));
  const config: E = cast<E>(data, undefined, undefined, undefined, __type_E);
  return config;
};
