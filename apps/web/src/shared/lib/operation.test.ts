import { beforeEach, describe, expect, it } from "vitest";
import { clearOperation, loadOperation, saveOperation } from "./operation";

describe("operation storage", () => {
  beforeEach(() => sessionStorage.clear());
  it("saves, loads and clears an operation", () => {
    const operation = { key: "key", body: { amount: "10.00" } };
    saveOperation("credit", operation);
    expect(loadOperation("credit")).toEqual(operation);
    clearOperation("credit");
    expect(loadOperation("credit")).toBeNull();
  });
  it.each(["bad json", "null", "{}", '{"key":"","body":{}}', '{"key":"k"}'])(
    "rejects malformed data %s",
    (value) => {
      sessionStorage.setItem("credit", value);
      expect(loadOperation("credit")).toBeNull();
    },
  );
});
