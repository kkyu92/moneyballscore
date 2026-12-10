import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { LeagueSelector, leagueFromPath } from "../LeagueSelector";
import { LEAGUE_NAVS, isNavGroup } from "../Header";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(() => "/"),
}));

const mockedUsePathname = vi.mocked(usePathname);

beforeEach(() => {
  mockedUsePathname.mockReturnValue("/");
});

describe("LeagueSelector", () => {
  it("KBO 가 default active state (pathname=/)", () => {
    mockedUsePathname.mockReturnValue("/");
    render(<LeagueSelector />);

    const kboTab = screen.getByRole("link", { name: /KBO/ });
    expect(kboTab).toHaveAttribute("aria-current", "page");

    const mlbTab = screen.getByRole("link", { name: /MLB/ });
    expect(mlbTab).not.toHaveAttribute("aria-current");
  });

  it("pathname=/mlb 일 때 MLB pill active + sub-NAV 가 MLB 로 전환", () => {
    mockedUsePathname.mockReturnValue("/mlb");

    // pill active state
    const { unmount } = render(<LeagueSelector />);
    const mlbTab = screen.getByRole("link", { name: /MLB/ });
    expect(mlbTab).toHaveAttribute("aria-current", "page");
    expect(mlbTab).toHaveAttribute("href", "/mlb");
    unmount();

    // sub-NAV switches: leagueFromPath('/mlb') → 'mlb', LEAGUE_NAVS.mlb → 16 sub-route (1 top-level + 13 경기·팀 + 2 포스트시즌)
    const league = leagueFromPath("/mlb");
    expect(league).toBe("mlb");
    const mlbNav = LEAGUE_NAVS[league];
    expect(mlbNav.length).toBeGreaterThan(0);
    const labels = mlbNav.flatMap((item) =>
      isNavGroup(item) ? item.items.map((sub) => sub.label) : [item.label],
    );
    expect(labels).toContain("Wild Card");
    expect(labels).toContain("Statcast");
  });

  it("모바일 variant 는 mobile container 클래스 + onSelect 콜백 호출", () => {
    mockedUsePathname.mockReturnValue("/");
    const onSelect = vi.fn();
    const { container } = render(
      <LeagueSelector variant="mobile" onSelect={onSelect} />,
    );

    const group = container.querySelector('[role="group"]');
    expect(group).toBeTruthy();
    // mobile variant 는 border-b 클래스로 mobile 식별
    expect(group?.className).toContain("border-b");

    // 모든 pill click 가능 + onSelect 호출
    const tabs = within(group as HTMLElement).getAllByRole("link");
    expect(tabs).toHaveLength(3);
    tabs[1].click(); // MLB
    expect(onSelect).toHaveBeenCalledWith("mlb");
  });

  it("a11y — role=group + 각 pill link + aria-label", () => {
    mockedUsePathname.mockReturnValue("/lotto/methodology");
    render(<LeagueSelector />);

    const group = screen.getByRole("group");
    expect(group).toHaveAttribute("aria-label", "리그 선택");

    const tabs = within(group).getAllByRole("link");
    expect(tabs).toHaveLength(3);

    // 로또 active when pathname=/lotto/methodology
    const lottoTab = screen.getByRole("link", { name: /로또/ });
    expect(lottoTab).toHaveAttribute("aria-current", "page");
  });

  it("KBO sub-NAV 보존 — leagueFromPath('/') → kbo 안 4 top-level 유지 (cycle 1064 plan #20 polish)", () => {
    // cycle 1064 plan #20: 6 top-level → 4 압축 (22→11 link, Header.tsx 정합 cycle 1070). "오늘" link + 3 group
    // (예측·기록 / 팀·선수 / 커뮤니티). 더보기 8 link 해체 → Footer "도움말" column 단독 노출.
    // /insights /calendar /seasons → Footer "리뷰·시즌"/"AI 예측" column 단독 노출.
    const kboNav = LEAGUE_NAVS.kbo;
    const labels = kboNav.map((item) =>
      isNavGroup(item) ? item.label : item.label,
    );

    // 신규 박제된 NAV 라벨 (4 top-level: 오늘 + 예측·기록 + 팀·선수 + 리뷰·시즌 — 커뮤니티 2026-12-10 숨김)
    expect(labels).toContain("오늘");
    expect(labels).toContain("예측·기록");
    expect(labels).toContain("팀·선수");
    expect(labels).toContain("리뷰·시즌");
    expect(labels).not.toContain("커뮤니티");

    // top-level 4 items (cycle 1749 리뷰·시즌 추가, 2026-12-10 커뮤니티 숨김)
    expect(labels.length).toBe(4);

    // 해체된 그룹 (더보기 dumping ground 해체)
    expect(labels).not.toContain("더보기");
    expect(labels).not.toContain("분석");
    expect(labels).not.toContain("기록");

    // KBO NAV 에 "로또" 그룹은 없어야 함 (LEAGUE_NAVS.lotto 로 분리됨)
    expect(labels).not.toContain("로또");

    // leagueFromPath fallback
    expect(leagueFromPath("/")).toBe("kbo");
    expect(leagueFromPath("/predictions")).toBe("kbo");
    expect(leagueFromPath("/analysis/game/1")).toBe("kbo");
    expect(leagueFromPath("/mlb")).toBe("mlb");
    expect(leagueFromPath("/mlb/something")).toBe("mlb");
    expect(leagueFromPath("/lotto")).toBe("lotto");
    expect(leagueFromPath("/lotto/methodology")).toBe("lotto");
  });

  it("en/mlb 미러 경로도 MLB league 로 인식 (cycle 2130 IA 정정 — /en/mlb/* 가 KBO default 로 오분류되던 버그)", () => {
    expect(leagueFromPath("/en/mlb")).toBe("mlb");
    expect(leagueFromPath("/en/mlb/team/NYY")).toBe("mlb");
    expect(leagueFromPath("/en/mlb/calendar")).toBe("mlb");
    expect(leagueFromPath("/en/mlb/matchup/NYY/BOS")).toBe("mlb");
    expect(leagueFromPath("/en/mlb/games/2026-08-14")).toBe("mlb");
  });

  it("pathname=/en/mlb 일 때 MLB pill active + sub-NAV 가 MLB 로 전환", () => {
    mockedUsePathname.mockReturnValue("/en/mlb/team/NYY");
    render(<LeagueSelector />);

    const mlbTab = screen.getByRole("link", { name: /MLB/ });
    expect(mlbTab).toHaveAttribute("aria-current", "page");

    const kboTab = screen.getByRole("link", { name: /KBO/ });
    expect(kboTab).not.toHaveAttribute("aria-current");
  });

  it("EN pathname(/en/mlb/*) — aria-label 'League' + 로또 pill 'Lotto' + MLB 'Beta' badge (cycle 2141 nav label i18n)", () => {
    mockedUsePathname.mockReturnValue("/en/mlb/team/NYY");
    render(<LeagueSelector />);

    expect(screen.getByRole("group")).toHaveAttribute("aria-label", "League");
    expect(screen.getByRole("link", { name: /Lotto/ })).toBeTruthy();
    expect(screen.getByText("Beta")).toBeTruthy();
    expect(screen.queryByText("베타")).toBeNull();
  });

  it("KO pathname — aria-label '리그 선택' + '로또'/'베타' KO 유지 (변경 없음)", () => {
    mockedUsePathname.mockReturnValue("/lotto/methodology");
    render(<LeagueSelector />);

    expect(screen.getByRole("group")).toHaveAttribute("aria-label", "리그 선택");
    expect(screen.getByRole("link", { name: /로또/ })).toBeTruthy();
  });
});
