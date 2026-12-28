# @loom/lib-utils

General-purpose utilities shared by Loom's packages. They have no dependencies
on other Loom packages.

```ts
import { wait } from '@loom/lib-utils';

await wait(1000); // Wait 1 second
```

## Contents

- **Data structures**: `ArrayQueue` and `BufferedAsyncIterable`.
- **Async**: `Deferred`, `wait()`, `waitFor()`, `withTimeout()`, `execAsync()`
  and `runAsyncMain()`.
- **Strings and errors**: `ellipsis()`, `ellipsisAround()`, `errToString()`,
  `validationErrsToString()`, `addressInfoToString()` and `nonSafeRandom()`,
  which must not be used where security matters.
- **Objects and sets**: `pick()` and `setMap()`.
- **Environment variables**: `getEnvVar()` and `fillEnvVarsPlaceholders()`.
- **Files and persistence**: `sniffContentType()`, `sniffImageMime()` and
  `sanitizeForJsonb()`.
- **Search**: `rrfFuseResults()`, which merges rankings via Reciprocal Rank
  Fusion.
