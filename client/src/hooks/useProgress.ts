import { ProgressEndpoints, type ProgressInput } from "../endpoints/progress.endpoints"
import { useApiMutation, useApiQuery } from "./useApi"

export function useProgress() {
  const query = useApiQuery(["progress"], () => ProgressEndpoints.fetchAll())
  const save = useApiMutation(
    (v: ProgressInput & { lessonId: string }) => {
      const { lessonId, ...input } = v
      return ProgressEndpoints.save(lessonId, input)
    },
    { invalidate: [["progress"]] },
  )
  const byLesson = new Map((query.data ?? []).map((p) => [p.lessonId, p]))
  return { ...query, byLesson, save }
}
