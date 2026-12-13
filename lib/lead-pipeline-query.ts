import { STAGES, TAGS, isStage, isTag } from "@/lib/lead-pipeline-policy"

type Raw = Record<string, string | string[] | undefined>
const one = (value: string | string[] | undefined) => typeof value === "string" ? value : undefined

/** Reads the page's query string into a view and safe filters. Anything unknown is dropped, never passed on. */
export function parsePipelineQuery(raw: Raw) {
  const stage = one(raw.stage), tag = one(raw.tag), owner = one(raw.owner), q = one(raw.q)?.trim().slice(0, 100)
  return {
    page: /^[1-9]\d{0,3}$/.test(one(raw.page) ?? "") ? Number(one(raw.page)) : 1,
    view: one(raw.view) === "table" ? "table" as const : "board" as const,
    error: one(raw.error)?.slice(0, 200),
    filters: {
      stage: isStage(stage) ? stage : undefined,
      tag: isTag(tag) ? tag : undefined,
      owner: owner && (owner === "unassigned" || /^[\w-]{1,64}$/.test(owner)) ? owner : undefined,
      q: q || undefined,
    },
  }
}

/** Current time in ms. Pages call this instead of Date.now() so every card measures from the same moment. */
export const nowMs = () => Date.now()
