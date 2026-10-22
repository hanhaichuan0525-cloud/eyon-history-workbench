/**
 * 界面文本转义：模型产出的卷宗只当纯文本渲染，永不成为标记、模板或事件处理器。
 * 单独成文件是为了让 alchemyView 与 alchemyDossier 共用同一份实现，避免两处漂移。
 */
export function escapeAlchemyText(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/gu, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]!));
}
