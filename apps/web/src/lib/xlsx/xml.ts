/**
 * 轻量 XML DOM 适配：浏览器用原生 DOMParser；Node/Vitest 环境懒加载 @xmldom/xmldom（devDependency）。
 * 所有读取都按 localName 匹配，兼容任意命名空间前缀（xdr:、etc:、a:、r:、x14: 等）。
 */
type XmlParserCtor = new () => { parseFromString(source: string, mimeType: string): Document };

let parserCtor: XmlParserCtor | null = null;

/** 初始化 XML 解析器（parseWorkbook 开头 await 一次即可；之后全部同步解析） */
export async function ensureXmlParser(): Promise<void> {
  if (parserCtor !== null) return;
  const g = globalThis as typeof globalThis & { DOMParser?: XmlParserCtor };
  if (typeof g.DOMParser === 'function') {
    parserCtor = g.DOMParser;
    return;
  }
  const mod = (await import('@xmldom/xmldom')) as unknown as { DOMParser: XmlParserCtor };
  parserCtor = mod.DOMParser;
}

export function parseXml(text: string): Document {
  if (parserCtor === null) throw new Error('XML 解析器尚未初始化（请先 await ensureXmlParser()）');
  return new parserCtor().parseFromString(text, 'text/xml');
}

export function localNameOf(node: Node): string {
  const withLocal = node as Node & { localName?: string | null };
  if (typeof withLocal.localName === 'string' && withLocal.localName !== '') return withLocal.localName;
  const name = node.nodeName ?? '';
  const idx = name.indexOf(':');
  return idx >= 0 ? name.slice(idx + 1) : name;
}

export function isElement(node: Node | null | undefined): node is Element {
  return node !== null && node !== undefined && node.nodeType === 1;
}

/** 直接子元素（可按 localName 过滤） */
export function childElements(parent: Node, name?: string): Element[] {
  const out: Element[] = [];
  const children = parent.childNodes;
  for (let i = 0; i < children.length; i += 1) {
    const child = children.item(i);
    if (isElement(child) && (name === undefined || localNameOf(child) === name)) out.push(child);
  }
  return out;
}

export function firstChild(parent: Node, name: string): Element | null {
  const children = parent.childNodes;
  for (let i = 0; i < children.length; i += 1) {
    const child = children.item(i);
    if (isElement(child) && localNameOf(child) === name) return child;
  }
  return null;
}

/** 所有后代元素（文档顺序；可按 localName 过滤） */
export function descendantElements(parent: Node, name?: string): Element[] {
  const out: Element[] = [];
  const visit = (node: Node): void => {
    const children = node.childNodes;
    for (let i = 0; i < children.length; i += 1) {
      const child = children.item(i);
      if (!isElement(child)) continue;
      if (name === undefined || localNameOf(child) === name) out.push(child);
      visit(child);
    }
  };
  visit(parent);
  return out;
}

/** 按 localName 读取属性（同时兼容 r:id 这类带前缀属性与无前缀属性） */
export function getAttr(el: Element, name: string): string | null {
  const attrs = el.attributes;
  if (!attrs) return null;
  for (let i = 0; i < attrs.length; i += 1) {
    const attr = attrs.item(i);
    if (!attr) continue;
    if (attr.name === name || localNameOf(attr) === name) return attr.value;
  }
  return null;
}

/** 元素文本（拼接所有文本子节点；xmldom 与浏览器均支持 textContent） */
export function textOf(el: Element | null | undefined): string {
  if (!el) return '';
  return el.textContent ?? '';
}

export function parseXmlDocument(text: string): Document {
  return parseXml(text);
}
