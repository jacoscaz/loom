import { cast, ReceiveType, resolveReceiveType } from "@runtyped/type";

export const readEnv = <E extends object>(__type_E?: ReceiveType<E>): E => {
  __type_E = resolveReceiveType(__type_E);
  const env: E = cast<E>(process.env, undefined, undefined, undefined, __type_E);
  return env;
};
