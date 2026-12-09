// Static checks for what Node cannot run: the engine-recipes examples and the Godot / Unity director APIs.
// Godot / Unity were not compiled here; these regexes only keep the call sites and signatures in step.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const RECIPES = read('skills/game-hit-feel-add/references/engine-recipes.md');
const SKILL_DOCS = [
  'skills/game-hit-feel-add/SKILL.md',
  'skills/game-hit-feel-add/references/engine-recipes.md',
  'skills/game-hit-feel-add/references/tiers-and-channels.md',
];

function codeBlocks(md) {
  return [...md.matchAll(/```(\w+)\n([\s\S]*?)```/g)].map((m) => ({ lang: m[1], body: m[2] }));
}

// consume([...]) / Consume(new[] { ... }) with a literal action list
const CONSUME_LIST = /\b[Cc]onsume\(\s*(?:new\[\]\s*\{([^}]*)\}|\[([^\]]*)\])\s*\)/g;
const quoted = (s) => [...s.matchAll(/['"]([a-z_]+)['"]/g)].map((m) => m[1]);

// A dispatch is a branch on the consumed action that calls something, written after the consume call.
// Input conditions such as is_action_pressed("dodge") come before it and do not count.
const DISPATCH = {
  gdscript: /^\s*"([a-z_]+)":\s*\n\s+\w+\(/gm,
  js: /===\s*'([a-z_]+)'\s*\)\s*(?:this\.)?\w+\(/g,
  csharp: /\bcase\s+"([a-z_]+)":\s*\w+\(/g,
};
const uniqSorted = (xs) => [...new Set(xs)].sort();

test('every recipe presses, consumes (legal list) and dispatches the same actions, none dropped', () => {
  const blocks = codeBlocks(RECIPES).filter((b) => /\b[Cc]onsume\(/.test(b.body));
  assert.deepEqual(blocks.map((b) => b.lang).sort(), ['csharp', 'gdscript', 'js'], 'one consume example per engine');
  for (const { lang, body } of blocks) {
    const lists = [...body.matchAll(CONSUME_LIST)];
    assert.equal(lists.length, 1, `${lang}: exactly one consume call with a literal legal list`);
    const legal = uniqSorted(quoted(lists[0][1] ?? lists[0][2]));
    assert.ok(legal.length >= 2, `${lang}: legal list must name attack and dodge`);
    const pressed = uniqSorted([...body.matchAll(/\b[Pp]ress\(\s*['"]([a-z_]+)['"]/g)].map((m) => m[1]));
    const after = body.slice(lists[0].index + lists[0][0].length);
    const dispatched = uniqSorted([...after.matchAll(DISPATCH[lang])].map((m) => m[1]));
    assert.deepEqual(pressed, legal, `${lang}: every legal action is pressed, nothing else`);
    assert.deepEqual(dispatched, legal, `${lang}: every legal action has its own branch after consume`);
  }
});

test('recipe consume calls pass only the legal list (the director owns the clock)', () => {
  let consumes = 0;
  for (const m of RECIPES.matchAll(/\b(?:Feedback|feedback|director)\.[Cc]onsume\(/g)) {
    const after = RECIPES.slice(m.index + m[0].length);
    assert.match(after, /^\s*(?:new\[\]\s*\{[^}]*\}|\[[^\]]*\])\s*\)/, `unexpected consume args near: ${m[0]}${after.slice(0, 40)}`);
    consumes++;
  }
  assert.equal(consumes, 3);
  for (const m of RECIPES.matchAll(/\b(?:Feedback|feedback|director)\.[Pp]ress\(/g)) {
    const after = RECIPES.slice(m.index + m[0].length);
    assert.match(after, /^\s*['"][a-z_]+['"]\s*\)/, `unexpected press args near: ${m[0]}${after.slice(0, 40)}`);
  }
});

test('docs never read TintModes unguarded (Phaser 3 has no TintModes)', () => {
  for (const rel of SKILL_DOCS) {
    const text = read(rel);
    assert.doesNotMatch(text, /TintModes\.[A-Z]/, `${rel}: write Phaser.TintModes?.FILL`);
  }
});

test('docs configure tick mode through the director clock, not a separate unit switch', () => {
  for (const rel of SKILL_DOCS) {
    const text = read(rel);
    assert.doesNotMatch(text, /bufferUnit|use_ticks|UseTicks/, `${rel}: unit must follow the clock`);
  }
  assert.match(RECIPES, /bufferTickClock/);
  assert.match(RECIPES, /use_tick_clock/);
  assert.match(RECIPES, /UseTickClock/);
});

test('Unity director: clock-bound Press / Consume only, and its buffer calls match InputBuffer', () => {
  for (const dir of ['code/unity', 'skills/game-hit-feel-add/examples/unity']) {
    const director = read(`${dir}/HitFeelDirector.cs`);
    const buffer = read(`${dir}/InputBuffer.cs`);
    assert.match(director, /public void Press\(string action\)/);
    assert.match(director, /public string Consume\(IList<string> legal = null\)/);
    assert.match(director, /public void UseTickClock\(System\.Func<int> clock, int windowTicks = 7\)/);
    assert.doesNotMatch(director, /\b(?:Press|Consume)\(\s*(?:string \w+,\s*)?int\b/, 'no per-call timestamp overloads');
    assert.match(buffer, /public void Press\(string action, int now\)/);
    assert.match(buffer, /public string Consume\(int now, IList<string> legal = null\)/);
    assert.doesNotMatch(buffer, /UseTicks/);
    // Forward every argument: dropping legal (or the action) must fail here.
    assert.match(director, /public void Press\(string action\)\s*\{\s*inputBuffer\.Press\(action, BufferNow\);\s*\}/);
    assert.match(director, /public string Consume\(IList<string> legal = null\)\s*\{\s*return inputBuffer\.Consume\(BufferNow, legal\);\s*\}/);
    for (const [, name, args] of director.matchAll(/inputBuffer\.(Press|Consume)\(([^;]*)\);/g)) {
      assert.ok(['action, BufferNow', 'BufferNow, legal'].includes(args.trim()), `${name}(${args}) must forward (action|legal) with BufferNow`);
    }
    // A tick clock whose owner was destroyed: clear the queue and go back to SimNow + the ms window.
    assert.match(director, /private int _msWindow = 120;/);
    const drop = director.match(/private void DropTickClock\(\)\s*\{([^}]*)\}/);
    assert.ok(drop, 'DropTickClock missing');
    assert.match(drop[1], /_tickClock = null;/);
    assert.match(drop[1], /inputBuffer\.Clear\(\);/);
    assert.match(drop[1], /inputBuffer\.Window = _msWindow;/);
    assert.match(director, /_tickClock\.Target is UnityEngine\.Object owner && owner == null\)\s*\{\s*DropTickClock\(\);\s*return SimNow;/);
  }
});

test('Godot director: clock-bound press / consume only, and its buffer calls match input_buffer.gd', () => {
  for (const dir of ['code/godot', 'skills/game-hit-feel-add/examples/godot']) {
    const director = read(`${dir}/feedback_director.gd`);
    const buffer = read(`${dir}/input_buffer.gd`);
    assert.match(director, /^func press\(action: String\) -> void:/m);
    assert.match(director, /^func consume\(legal = null\) -> String:/m);
    assert.match(director, /^func use_tick_clock\(clock: Callable, window_ticks := 7\) -> void:/m);
    assert.match(buffer, /^func press\(action: String, now: int\) -> void:/m);
    assert.match(buffer, /^func consume\(now: int, legal = null\) -> String:/m);
    assert.doesNotMatch(buffer, /use_ticks/);
    // Forward every argument: dropping legal (or the action) must fail here.
    assert.match(director, /^func press\(action: String\) -> void:\n\tinput_buffer\.press\(action, buffer_now\(\)\)\n/m);
    assert.match(director, /^func consume\(legal = null\) -> String:\n\treturn input_buffer\.consume\(buffer_now\(\), legal\)\n/m);
    // A tick clock whose target was freed: clear the queue and go back to sim_now + the ms window.
    assert.match(director, /^var _ms_window := 120\b/m);
    const drop = director.match(/^func _drop_tick_clock\(\) -> void:\n((?:\t.*\n)+)/m);
    assert.ok(drop, '_drop_tick_clock missing');
    assert.match(drop[1], /_using_ticks = false/);
    assert.match(drop[1], /input_buffer\.clear\(\)/);
    assert.match(drop[1], /input_buffer\.window = _ms_window/);
    const now = director.match(/^func buffer_now\(\) -> int:\n((?:\t.*\n)+)/m);
    assert.ok(now, 'buffer_now missing');
    assert.match(now[1], /if _using_ticks and not _tick_clock\.is_valid\(\):\n\t\t_drop_tick_clock\(\)/);
  }
});
