
export const exitWithMessage = (message: string, code: number = 0) => {
  console.error(message);
  process.exit(code);
};
