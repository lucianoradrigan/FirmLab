import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

// Etapa 17.1: the query error builds its DOM dump only when read, and still carries it.
it("a failed query still reports the page it searched", () => {
  render(<p>only this paragraph</p>);
  let caught: unknown;
  try {
    screen.getByText("missing text");
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeInstanceOf(Error);
  const error = caught as Error;
  expect(error.name).toBe("TestingLibraryElementError");
  expect(error.message).toMatch(/Unable to find an element with the text: missing text/);
  expect(error.message).toMatch(/only this paragraph/);
});
