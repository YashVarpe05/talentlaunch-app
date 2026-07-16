import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";

const resumeNodeIdentityKey = new PluginKey("resumeNodeIdentity");

export const ResumeNodeIdentity = Extension.create({
  name: "resumeNodeIdentity",

  addGlobalAttributes() {
    return [{
      types: ["heading", "paragraph"],
      attributes: {
        resumeId: {
          default: null,
          parseHTML: (element) => element.getAttribute("data-resume-id"),
          renderHTML: (attributes) => typeof attributes.resumeId === "string"
            ? { "data-resume-id": attributes.resumeId }
            : {},
        },
      },
    }];
  },

  addProseMirrorPlugins() {
    return [new Plugin({
      key: resumeNodeIdentityKey,
      appendTransaction: (_transactions, _oldState, newState) => {
        const used = new Set<string>();
        const missing: Array<{ position: number; id: string }> = [];
        newState.doc.descendants((node, position) => {
          if (node.type.name !== "heading" && node.type.name !== "paragraph") return true;
          const current = typeof node.attrs.resumeId === "string" ? node.attrs.resumeId : "";
          if (current && !used.has(current)) {
            used.add(current);
            return true;
          }
          let id = globalThis.crypto.randomUUID();
          while (used.has(id)) id = globalThis.crypto.randomUUID();
          used.add(id);
          missing.push({ position, id });
          return true;
        });
        if (!missing.length) return null;
        const transaction = newState.tr;
        for (const entry of missing) {
          const node = transaction.doc.nodeAt(entry.position);
          if (node) transaction.setNodeMarkup(entry.position, undefined, { ...node.attrs, resumeId: entry.id });
        }
        return transaction.setMeta("addToHistory", false);
      },
    })];
  },
});
