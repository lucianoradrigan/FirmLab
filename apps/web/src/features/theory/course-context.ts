import { createContext, use } from "react";

/** The course a theory text belongs to: cross-references and figures resolve against it. */
export const CourseContext = createContext("");
export const useCourse = (): string => use(CourseContext);
