# @loom/lib-models

Clients for inference providers.

| Type | Factory | Providers |
| --- | --- | --- |
| Completion | `completionModel()` | `anthropic`, `openai`, `tensorx` |
| Embedding | `embeddingModel()` | `openai` |
| Transcription | `transcriptionModel()` | `openai` |
| Speech synthesis | `synthesisModel()` | `openai` |

The `openai` provider works with any OpenAI-compatible API via `base_url`.

## Usage

```ts
import { completionModel, embeddingModel } from '@loom/lib-models';

const completion_model = completionModel('tensorx', {
  model: 'z-ai/glm-5.3-flash',
  api_key,
  max_output_size: 20_000,
  max_context_size: 200_000,
  timeout: 60_000,
});

const embedding_model = embeddingModel('openai', {
  model: 'qwen/qwen3-embedding-8b',
  api_key,
  base_url: 'https://api.tensorx.ai/v1',
  dimensions: 1536,
});
```

Completion results report the size of the prompt (`input_size`), the share of it
that was read from the provider's cache (`cached_size`) and the size of the
response (`output_size`), all in tokens. `max_context_size` is the size of the
model's context window, also in tokens.

The `timeout` of completion models, in milliseconds, measures silence rather
than total duration: it restarts whenever the provider streams a new chunk.
