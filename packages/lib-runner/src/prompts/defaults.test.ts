import { describe, test } from 'node:test';
import assert from 'node:assert';
import type { SessionType } from '@loom/lib-proto';
import { default_prompts } from './defaults.js';

const prompt = (session_type: SessionType) => default_prompts.getSystemPrompt({ name: 'test', session_id: 's1', session_type });

describe('default prompts', () => {

  test('interactive sessions are told that their output is sent to the user', () => {
    assert.match(prompt('interactive'), /text output is sent to the user/);
  });

  for (const type of ['background', 'compaction'] as const) {
    test(`${type} sessions are told that their output is their result`, () => {
      assert.doesNotMatch(prompt(type), /private|only by using tools/);
      assert.match(prompt(type), /text output is returned as the result/);
    });
  }

});
