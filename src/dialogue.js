/**
 * A minimal node-graph dialogue runner.
 *
 * Adapted from Veilspire's src/systems/DialogueTree.js
 * (https://github.com/Lunaneco/veilspire), MIT License,
 * Copyright (c) 2026 Lunaneco. The full notice is in THIRD_PARTY_NOTICES.md.
 *
 * The runner keeps no UI of its own: it emits the current node and its visible
 * choices, and the caller renders them. This copy adds disabled choices and
 * support for effect callbacks that open the game's existing bag panel.
 */
export class DialogueRunner {
  constructor(ctx = {}) {
    this.ctx = ctx;
    this.tree = null;
    this.nodeId = null;
    this.onNode = null;
    this.onEnd = null;
  }

  get active() {
    return this.nodeId !== null;
  }

  start(tree, entry = 'start') {
    this.tree = tree;
    this.goto(this.resolveEntry(entry));
  }

  resolveEntry(entry) {
    return typeof entry === 'function' ? entry(this.ctx) : entry;
  }

  visibleChoices(node) {
    return (node.choices ?? []).filter((choice) => !choice.when || choice.when(this.ctx));
  }

  isDisabled(choice) {
    return typeof choice.disabled === 'function'
      ? choice.disabled(this.ctx)
      : Boolean(choice.disabled);
  }

  goto(id) {
    const node = this.tree?.[id];
    if (!node) {
      this.end();
      return;
    }
    this.nodeId = id;
    node.onEnter?.(this.ctx);
    this.onNode?.(node, this.visibleChoices(node));
  }

  choose(index) {
    const node = this.tree?.[this.nodeId];
    if (!node) return;
    const choices = this.visibleChoices(node);
    const choice = choices[index];
    if (!choice || this.isDisabled(choice)) return;
    choice.effect?.(this.ctx);
    if (choice.next) this.goto(choice.next);
    else this.end();
  }

  end() {
    this.nodeId = null;
    this.tree = null;
    this.onEnd?.();
  }
}
