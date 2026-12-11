export type ProseState = 'drafting' | 'translating' | 'translated' | 'original' | 'empty' | 'stopped' | 'failed';
export type ProseDraft = { label: string; text: string };
export type ProseProgress = (state: ProseState, drafts?: readonly ProseDraft[]) => void;
export type ProsePreview = {
  label: string;
  state: ProseState;
  sections: Array<{ label: string; drafts: ProseDraft[] }>;
};

/** 当前聊天中的最近一次操作。异步回来晚的请求不抢占较新的预览。 */
export class ProsePreviewStore {
  private revision = 0;
  private group?: string;
  private latest?: ProsePreview;
  private readonly retiredGroups = new Set<string>();
  private readonly changed: () => void;

  constructor(changed: () => void) { this.changed = changed; }

  read(): ProsePreview | undefined {
    return this.latest ? structuredClone(this.latest) : undefined;
  }

  clear(): void {
    this.revision++;
    this.group = undefined;
    this.latest = undefined;
    this.retiredGroups.clear();
    this.changed();
  }

  begin(label: string, group?: string, section = label): ProseProgress {
    if (group && this.retiredGroups.has(group)) return () => undefined;
    if (!group || group !== this.group || !this.latest) {
      if (this.group) this.retiredGroups.add(this.group);
      this.group = group;
      this.latest = { label, state: 'drafting', sections: [] };
    }
    const revision = ++this.revision;
    this.latest.state = 'drafting';
    this.changed();
    return (state, drafts) => {
      if (revision !== this.revision || !this.latest) return;
      this.latest.state = state;
      if (drafts?.length) {
        const index = this.latest.sections.findIndex(value => value.label === section);
        const next = { label: section, drafts: [...drafts] };
        if (index < 0) this.latest.sections.push(next);
        else this.latest.sections[index] = next;
      }
      this.changed();
    };
  }
}
