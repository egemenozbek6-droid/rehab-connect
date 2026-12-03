import type { Student } from '../types'
/** Öğrencinin tüm öğretmenleri (ana öğretmen + ek branş öğretmenleri). */
export const teachersOf = (s: Student): string[] => [s.teacherId, ...(s.teacherIds ?? [])].filter((id, i, a) => !!id && a.indexOf(id) === i)
