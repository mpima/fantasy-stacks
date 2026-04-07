import { describe, expect, it } from "vitest";
import {
  buildIntegrityConsoleFiltersFromUrlState,
  parseIntegrityConsoleUrlState,
  serializeIntegrityConsoleUrlState,
} from "@/lib/integrity-operator-console-url-state";

describe("integrity operator console URL state", () => {
  it("round-trips supported query params without changing view semantics", () => {
    const parsed = parseIntegrityConsoleUrlState(
      new URLSearchParams(
        "teamId=team-1&category=ledger&severity=HIGH&repairability=executable&actionableOnly=1&focus=corr-123"
      ),
      {
        validTeamIds: ["team-1", "team-2"],
      }
    );

    expect(parsed).toEqual({
      teamId: "team-1",
      category: "ledger",
      severity: "HIGH",
      repairability: "executable",
      actionableOnly: true,
      focusCorrelationId: "corr-123",
    });
    expect(serializeIntegrityConsoleUrlState(parsed)).toBe(
      "teamId=team-1&category=ledger&severity=HIGH&repairability=executable&actionableOnly=1&focus=corr-123"
    );
  });

  it("restores team deep-link state and drops unsupported values fail-closed", () => {
    const parsed = parseIntegrityConsoleUrlState(
      {
        teamId: "team-2",
        category: "not-real",
        severity: "SEVERE",
        repairability: "maybe",
        actionableOnly: "false",
        focus: "corr-456",
      },
      {
        validTeamIds: ["team-1", "team-2"],
      }
    );

    expect(parsed).toEqual({
      teamId: "team-2",
      category: "all",
      severity: "all",
      repairability: "all",
      actionableOnly: false,
      focusCorrelationId: "corr-456",
    });
    expect(buildIntegrityConsoleFiltersFromUrlState(parsed)).toEqual({
      category: "all",
      severity: "all",
      repairability: "all",
      actionableOnly: false,
    });
  });

  it("removes invalid team ids instead of trusting URL state blindly", () => {
    const parsed = parseIntegrityConsoleUrlState(
      new URLSearchParams("teamId=team-x&category=primary"),
      {
        validTeamIds: ["team-1", "team-2"],
      }
    );

    expect(parsed.teamId).toBe("");
    expect(parsed.category).toBe("primary");
    expect(serializeIntegrityConsoleUrlState(parsed)).toBe("category=primary");
  });
});
