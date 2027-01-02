import type { Format } from "../features/stack/types";

// PaddleLine copy (Paddle Stack until T11.10; code names, storage keys and the address keep that name), re-exported by ./site (CLAUDE.md: visitor-facing copy lives in src/config/site.ts and its modules).
/**
 * PaddleLine (`/paddle-stack`, Milestone 5): a free open-play queue for organizers. It runs on one
 * device or, once live, on several, and is a site tool, not a feature of the booking product (SPEC §3.1 "Feature claims").
 */
const ordinal = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
};

export const paddleStack = {
  title: "PaddleLine",
  lead: "A free open-play queue. Paste your players, pick a format, and the courts rotate on their own. No sign-up, nothing to install.",
  start: {
    titleLabel: "Game title (optional)",
    titlePlaceholder: "e.g. Sunday Open Play (ALL LEVELS)",
    playLabel: "Play",
    plays: [
      { id: "singles", label: "Singles" },
      { id: "doubles", label: "Doubles" },
    ] as { id: "singles" | "doubles"; label: string }[],
    /** T9.3: how results are kept, for the whole session. */
    scoringLabel: "Scoring",
    scorings: [
      { id: "points", label: "Points" },
      { id: "winner", label: "Winner only" },
    ] as { id: "points" | "winner"; label: string }[],
    courtsLabel: "Courts",
    /** The format radio group's legend. */
    formatLabel: "Rotation",
    namesLabel: "Players",
    namesHint:
      "One per line, or separated by commas. A list copied from Reclub or Messenger works as is: numbers like “1.” are ignored, and so are repeated names.",
    namesPlaceholder: "1. Andrew\n2. Maria\n3. Juan\n4. Jose",
    /** T10.4: the list as chips once the names are in. */
    namesDone: "Done",
    playersCount: (n: number) => (n === 1 ? "1 player" : `${n} players`),
    edit: "Edit the list",
    chipsHint: "Tap a name to set a level or a partner.",
    chipsHintLevel: "Tap a name to set a level.",
    formatCount: (n: number) => `${n} to choose from`,
    fewerCourts: "One court fewer",
    moreCourts: "One court more",
    levelFor: (name: string) => `Level for ${name}`,
    noLevel: "Any level",
    levels: [
      { value: 1, label: "Beginner" },
      { value: 2, label: "Intermediate" },
      { value: 3, label: "Advanced" },
    ] as { value: 1 | 2 | 3; label: string }[],
    /** Pairs, from a name's chip (T8.9, T10.4). */
    pair: "Pair with someone",
    pairHint: "They always play together, as one team",
    pairWho: "Who with?",
    unlockHint: "Each gets new partners from the line",
    unlock: "Unlock",
    needFour: "Add at least 4 players to start.",
    needTwo: "Add at least 2 players to start.",
    needAllPairs:
      "Round Robin is played all in pairs or with no pairs. Pair everyone, or unlock the pairs.",
    submit: "Start the stack",
    submitWith: (players: number, courts: number) =>
      `Start with ${players === 1 ? "1 player" : `${players} players`} on ${courts === 1 ? "1 court" : `${courts} courts`}`,
  },
  /** Order matters: the start screen shows them in this order, the left column then the right (the user's order, 2026-11-18). Each has a one-line hint, a badge and a longer explanation. */
  formats: [
    {
      id: "fair",
      column: "left",
      label: "Fair rotation",
      badge: "Fair matching",
      hint: "The next in line take the court, then go to the back.",
      details:
        "The players waiting longest take the free court: in doubles the next four, in singles the next two. In doubles, partners change from game to game: the board teams up the players who have partnered the least. When the game ends, everyone in it goes to the back of the line, so everyone plays about the same number of games, whoever wins.",
    },
    {
      id: "americano",
      column: "left",
      label: "Americano (Round Robin)",
      badge: "New partners",
      hint: "A new partner every game.",
      details:
        "The waiting players with the fewest games take the free court, with the partners they’ve had least, so over the night everyone partners as many people as the numbers allow. Once the same four run out of new partners, it mixes them with the others, so someone may play two games in a row. Everyone keeps their own wins, losses and points. In singles it’s a new opponent every game. Partners change every game, so pairs can’t be locked.",
    },
    {
      id: "winners-split",
      column: "left",
      label: "Winners stay, split up",
      badge: "Competitive",
      hint: "Winners keep the court but split up, each with a new partner.",
      details:
        "The winners stay on and play against each other, each with a new partner from the front of the line; the losers go to the back. Two wins in a row and all four go off, so nobody holds a court all night. A locked pair that wins stays together and plays the next team. Doubles only.",
    },
    {
      id: "mexicano",
      column: "right",
      label: "Mexicano",
      badge: "Score matching",
      hint: "Matched by the standings, so games stay close.",
      details:
        "The waiting players with the fewest games take the free court. The first games are matched by skill level where you set one; after that, by the live standings. In each group of four, 1st and 4th play 2nd and 3rd; in singles, 1st plays 2nd. Partners change from game to game, so pairs can’t be locked.",
    },
    {
      id: "winners-losers",
      column: "right",
      label: "Winners vs Losers",
      badge: "Competitive",
      hint: "Winners play winners, losers play losers.",
      details:
        "After each game the winners line up to play other winners, and the losers other losers. New players fit either side. If there aren’t enough of one, the court takes whoever has waited longest.",
    },
    {
      id: "skill-groups",
      column: "right",
      label: "Skill groups",
      badge: "Skill matching",
      hint: "The next game is players of the same level.",
      details:
        "The player waiting longest goes on next, with the next players in line at the same level. Players with no level fit any group. If the line can’t make a group at one level, the court takes the front of the line, so nobody waits forever. Set the levels on the names above.",
    },
  ] as {
    id: Format;
    column: "left" | "right";
    label: string;
    badge: string;
    hint: string;
    details: string;
  }[],
  board: {
    court: "Court",
    waiting: "Waiting for 4 players",
    vs: "vs",
    waitingSingles: "Waiting for 2 players",
    /** T10.3a: over the courts, how to end a game. */
    tapWinner: "Game over? Tap the side that won.",
    tapWinnerOnly: "Game over? Tap the side that won. It’s saved at once.",
    sideWon: (team: string, court: number) => `${team} won, court ${court}`,
    justStarted: "Just started",
    minutes: (n: number) => `${n} min`,
    /** T10.3a: the score sheet. */
    score: {
      title: (court: number) => `Court ${court}: who won?`,
      close: "Close",
      target: "Playing to",
      loser: "Points for the losing side",
      points: (n: number) => `Loser scored ${n}`,
      more: "10 or more",
      fewer: "0 to 9",
      none: "No score",
      noneHint: "The game counts as played, with no winner",
      noneDone: (court: number) => `No score kept, court ${court}`,
      other: "Other score",
      back: "Back",
      won: (team: string, high: number, low: number) => `${team} won ${high}–${low}`,
    },
    /** T10.3a: what the message says after an undo. */
    undone: "Undone",
    /** T12.5: changes made here that another host's board left no room for; `what` is the one change's own message. */
    notKept: (count: number, what?: string) =>
      count > 1
        ? `Another host got there first, so ${count} of your changes weren’t kept.`
        : what
          ? `Another host got there first, so this wasn’t kept: ${what}`
          : "Another host got there first, so your last change wasn’t kept.",
    /** T10.3a: a court's own menu. */
    courtOptions: (n: number) => `Court ${n} options`,
    courtMenu: (n: number) => `Court ${n}`,
    replaceOpen: "Replace a player",
    replaceOpenHint: "Someone from the line takes over mid-game",
    replaceWho: "Who’s going off?",
    /** T10.3a: the next game, or who is at the front when the teams aren’t settled yet. */
    nextGame: "Next game",
    nextFree: "First free court",
    frontOfLine: "Front of the line",
    /** The message after a Winner only result (T9.3). */
    teamWon: (team: string) => `${team} won`,
    /** T10.2: goes back one change. */
    undo: "Undo",
    saveScore: "Save score",
    cancel: "Cancel",
    scoreFor: "Score for",
    tie: "A game can’t end in a tie.",
    badScore: "Scores are whole numbers from 0 to 99.",
    /** T9.2: the winning side needs 11 or more. */
    lowScore: "The winning score must be 11 or more.",
    upNext: "Up next",
    lineEmpty: "Nobody is waiting.",
    /** T10.3b: the board's tabs on a phone. */
    tabs: {
      label: "Board",
      courts: "Courts",
      line: (n: number) => `Line (${n})`,
      standings: "Standings",
    },
    /** T10.3b: the line, and a player's own menu. */
    afterThat: "After that",
    games: (n: number) => (n === 1 ? "1 game" : `${n} games`),
    gamesEach: (a: number, b: number) => `${a} and ${b} games`,
    playerOptions: (names: string[]) => `Options for ${names.join(" & ")}`,
    matchOptions: (a: string, b: string) => `Options for ${a} vs ${b}`,
    lineStatus: (games: number, place: number) =>
      `${games === 1 ? "1 game" : `${games} games`} played, ${place} in line`,
    /** A pair whose partners have played a different number of games. */
    pairStatus: (a: number, b: number, place: number) => `${a} and ${b} games played, ${place} in line`,
    restStatus: (games: string) => `${games} played, on a break`,
    pair: "Pair with someone",
    pairHint: "They play and queue as one team",
    pairWho: "Who with?",
    takeBreak: "Take a break",
    takeBreakHint: "Skips turns until you put them back",
    breakDone: (names: string[]) => `${names.join(" & ")} ${names.length > 1 ? "are" : "is"} on a break`,
    leaves: "Leaves for the day",
    leavesHint: "Off the list. You can undo this",
    leftDone: (names: string[]) => `${names.join(" & ")} left`,
    onBreak: "On a break",
    backInLine: "Back in line",
    addLabel: "Add players",
    addSubmit: "Add",
    /** Pair locks on the board (T8.9). */
    unlock: "Unlock",
    unlockHint: "Each plays and queues on their own again",
    /** A Round Robin played in pairs takes late arrivals as a pair. */
    addPairLabel: "Add a pair",
    addPairFirst: "First player",
    addPairSecond: "Second player",
    addPairSubmit: "Add pair",
    /** T9.4: open or close a court during a session; any court can close, from its own menu (2026-12-24). */
    courtsOpen: (n: number) => (n === 1 ? "1 court open" : `${n} courts open`),
    addCourt: "Add a court",
    closeCourt: (n: number) => `Close court ${n}`,
    closeCourtHint: "After this game",
    /** T9.4 (the user's call, 2026-12-08): a busy court closes after its game. */
    courtClosing: "Closing after this game",
    keepCourt: "Keep court",
    keepCourtHint: "It goes on after this game",
    courtsMax: "12 courts is the most.",
    /** T9.5: replace a player on court, from the court's menu (T10.3a). */
    replaceTitle: (names: string[]) => `Replace ${names.join(" & ")}`,
    replaceIn: "Who comes in",
    replaceNext: (names: string[]) => `Next in line: ${names.join(" & ")}`,
    replaceWhere: (names: string[]) => `Where ${names.length > 1 ? "do" : "does"} ${names.join(" & ")} go?`,
    replaceFront: "Front of the line",
    replaceTimeOut: "On a break",
    replaceNobody: "Nobody is waiting to come in.",
    /** T9.6: fixed matches, set up from Up next; a match waits at its furthest-back player's place. */
    matchButton: "Fixed match",
    matchTitle: "Set up a fixed match",
    matchTeamA: "Team A",
    matchTeamB: "Team B",
    matchPickLabel: (team: string, n: number) => `${team}, player ${n}`,
    matchPick: "Pick a player",
    matchCreate: "Set up match",
    matchWaits: "The match waits at the place in line of its furthest-back player, and plays on the first free court once that turn comes.",
    matchShort: (n: number) => `A fixed match needs ${n} players waiting who aren’t in one already.`,
    matchEntry: (a: string, b: string) => `Fixed match: ${a} vs ${b}`,
    matchCancel: "Cancel match",
    matchCancelHint: "Everyone keeps their place in line",
  },
  /** T10.3a: the running session's header and its menu. */
  session: {
    players: (n: number) => (n === 1 ? "1 player" : `${n} players`),
    menu: "Session menu",
    live: {
      off: "Go live",
      on: "Live",
      reconnecting: "Reconnecting…",
      stopped: "Stopped",
      title: "Live link",
    },
    /** T12.6: this device came in with a co-host link. */
    cohost: "You’re a co-host",
    undoHint: "Takes back the last change",
    tvHint: "Full screen, for a TV or tablet by the courts",
    windowHint: "For a second screen",
    liveHint: "Links for players to follow and for co-hosts to help",
    endHint: "Shows the final standings",
    restartHint: "Clears the players and the scores",
  },
  standings: {
    title: "Standings",
    empty: "No scores yet.",
    place: "#",
    player: "Player",
    wins: "W",
    losses: "L",
    diff: "+/−",
    /** T10.3b: a player's last five games as dots, and their wins and losses. */
    tip: "Tap a player for their card.",
    last: "Last games",
    record: "W–L",
    /** T12.2: wins out of scored games. */
    winRate: "Win %",
    percent: (n: number | null) => (n === null ? "—" : `${n}%`),
    recent: (results: ("W" | "L")[]) => {
      const words = results.map((r) => (r === "W" ? "won" : "lost")).join(", ");
      return words.charAt(0).toUpperCase() + words.slice(1);
    },
  },
  end: {
    button: "End session",
    confirm: "End this session? The final standings stay on screen.",
    yes: "Yes, end it",
    no: "Keep playing",
  },
  ended: {
    title: "Final standings",
    again: "Start a new session",
  },
  /** T10.6b: what a finished session shows, to the organizer and on the live link. */
  recap: {
    summary: (date: string, players: number, games: number, courts: number) =>
      `${date}. ${players === 1 ? "1 player" : `${players} players`}, ${games === 1 ? "1 game" : `${games} games`}, ${courts === 1 ? "1 court" : `${courts} courts`}`,
    place: (n: number) => ordinal(n),
    noGames: "No game was scored.",
    find: "Find your name",
    found: (n: number) => (n === 0 ? "No player by that name." : n === 1 ? "1 player" : `${n} players`),
    playerNote: (place: number, won: number, lost: number) => `${ordinal(place)}, ${won} won, ${lost} lost`,
    noGamesFor: "No scored games",
    card: "Make this card",
    highlights: "Highlights",
    streak: "Longest win streak",
    inARow: (n: number) => `${n} in a row`,
    pair: "Best pair",
    closest: "Closest game",
    beat: (winners: string, losers: string) => `${winners} beat ${losers}`,
    beatThem: (losers: string) => `beat ${losers}`,
    andMore: (n: number) => `and ${n} more`,
    standings: "Full standings",
    players: (n: number) => (n === 1 ? "1 player" : `${n} players`),
    games: "All games",
    gameCount: (n: number) => (n === 1 ? "1 game" : `${n} games`),
    court: (n: number) => `Court ${n}`,
  },
  /** On a player's own page, above their games (T12.3): the recap's and their phone's. */
  myStats: {
    average: "Average points",
    averageOf: (scored: number, givenUp: number) => `${scored.toFixed(1)} scored, ${givenUp.toFixed(1)} given up`,
    partner: "Best partner",
    together: (names: string, won: number, lost: number) => `${names}, ${won}–${lost} together`,
    streak: "Best win streak",
  },
  tv: {
    open: "TV mode",
    exit: "Exit TV mode",
    /** Opens the TV board in its own window (`?tv=1`) that follows this one. */
    openWindow: "Open TV in a new window",
    /** The `?tv=1` window's name, so a second click reuses it. */
    windowName: "paddle-stack-tv",
    court: "Court",
    /** The banner when a court fills: "Next up on Court 2" (the user's call, 2026-11-12). */
    nowOn: "Next up on Court",
    vs: "vs",
    waiting: "Waiting for 4 players",
    waitingSingles: "Waiting for 2 players",
    upNext: "Up next",
    lineEmpty: "Nobody is waiting",
    /** Under "Next game" and "Up next" in the bottom band, and who comes after them (T10.5). */
    getReady: "Grab your paddles",
    frontOfLine: "Front of the line",
    then: "Then",
    /** Players on a time out, under Up next (T8.6). */
    onBreak: "On a break:",
    /** The wordmark beside the logo tile, lowercase like the site's (T8.6). */
    brand: "plotline",
    /** A court's last scored game, winner's score first (T8.6). */
    lastGame: (high: number, low: number) => `Last game ${high}–${low}`,
    /** Beside a side that won its last games together (from 2; T8.6). Also on the board's court cards. */
    streak: (n: number) => `${n} wins in a row`,
    footer: "PaddleLine by Plotline · free at plotline.fit/paddle-stack",
    /** The join QR in the bottom band while the stack is live (T6.6). */
    join: {
      title: "Follow on your phone",
      qrLabel: "QR code to follow this board on your phone",
    },
  },
  voice: {
    label: "Call out games",
    hint: "A chime, then the court and the names, when a court fills.",
    test: "Test the voice",
    unsupported: "This browser can’t speak, so call-outs are off.",
    /** What is said when a court fills (English only, the user's call 2026-11-12). */
    callOut: (court: number, a: string[], b: string[]) =>
      `Court ${court}: ${a.join(" and ")}, versus ${b.join(" and ")}.`,
    /** T9.5: what is said when a player on court is replaced. */
    swap: (court: number, inNames: string[], outNames: string[]) =>
      `Court ${court}: ${inNames.join(" and ")} in for ${outNames.join(" and ")}.`,
    sample: {
      court: 1,
      a: ["Andrew", "Juan"] as [string, string],
      b: ["Maria", "Jose"] as [string, string],
    },
  },
  share: {
    button: "Share standings",
    /** The image's heading when the session has no title. */
    defaultTitle: "Open play standings",
    /** The link on both share cards, bottom right (T8.7c). */
    footer: "plotline.fit/paddle-stack",
    failed: "Couldn’t make the image. Try again.",
    /** Share cards (T8.7): what a name in the standings does, for screen readers. */
    cardButtonFor: (name: string) => `Share card for ${name}`,
    dialogTitle: "Share a card",
    previewAlt: "Preview of the card",
    /** Each image's preview when the standings take more than one (T9.1). */
    pagesLabel: (n: number) => `The ${n} images, side by side`,
    pageAlt: (n: number, of: number) => `Preview of image ${n} of ${of}`,
    sizeLabel: "Size",
    sizes: { story: "Story", post: "Post" },
    backgroundLabel: "Court",
    /** The drawn courts' names, by id (colours in shareCards/backgrounds.ts). */
    backgrounds: {
      clay: "Clay",
      night: "Night",
      sage: "Sage",
      sand: "Sand",
    },
    /** The studio's tabs (T10.7b). */
    tabs: { font: "Font", court: "Court", layout: "Layout", show: "Show" },
    fontLabel: "Font",
    /** A score drawn in each font on its tile. */
    fontSample: "11–7",
    /** The cards' typefaces, named by feel (T10.7a; files in shareCards/cardFonts.ts). */
    fonts: {
      stadium: "Stadium",
      wide: "Wide",
      speed: "Speed",
      marker: "Marker",
    },
    photoLabel: "Your own photo",
    photoNote: "Your photo stays on this device.",
    photoChoice: "Your photo",
    photoChange: "Change photo",
    darknessLabel: "Darken the photo",
    saveButton: "Save",
    shareButton: "Share",
    drawing: "Making the card…",
    /** Inside Messenger, Facebook or Instagram, whose browser blocks downloads and sharing (T8.7). */
    inAppNote:
      "This app’s browser can’t save or share images. Tap the card, then press and hold it to save it, or open this page in Safari or Chrome (••• → Open in browser).",
    /** A card seen full screen (T13.1). */
    full: {
      /** The button in the corner of the studio's preview. */
      open: "See the card full screen",
      title: "Your card",
      alt: "The card",
      /** Each image, when the standings take more than one. */
      pageAlt: (n: number, of: number) => `Image ${n} of ${of}`,
      count: (n: number, of: number) => `${n} of ${of}`,
      /** On a touch screen: Save puts the image in Files on an iPhone, and this puts it in Photos. */
      holdNote: "Press and hold to save it to Photos.",
      /** Inside Messenger, Facebook or Instagram, in its place. */
      inAppNote:
        "This app’s browser can’t save or share images. Press and hold the card to save it, or open this page in Safari or Chrome (••• → Open in browser).",
    },
    /** The player card's labels (with `record` in the standings). */
    winRateLabel: "Win rate",
    streakLabel: "Best streak",
    points: "Points +/−",
    /** Beside the dots: every game, or the last few of a longer night. */
    results: "Wins and losses",
    lastGames: "Last games",
    noResults: "No games yet",
    winsPercent: (n: number) => `${n}% wins`,
    lastResults: (n: number) => `Last ${n} games`,
    /** Under a podium paddle's W–L, with Win % where one line has room for both (T12.2). */
    place: (n: number) => ordinal(n),
    placeAndRate: (n: number, rate: number) => `${ordinal(n)}, ${rate}%`,
    /** On the group card when the standings take more than one image (T9.1). */
    pageOf: (n: number, of: number) => `${n} of ${of}`,
    /** Arranging the player card (T8.7b, T10.7a). */
    layout: {
      hint: "Drag the card in the preview to move it.",
      size: "Card size",
      /** How solid the panel behind the text is, and the slider's value read out (T12.1). */
      opacity: "Card background",
      opacityValue: (n: number) => `${n}%`,
      lookLabel: "Layout",
      looks: {
        big: "Big score",
        tiles: "Tiles",
        strip: "Strip",
        sticker: "Sticker",
      },
      stickerHint: "A clear background, to put over a photo in your story.",
      /** The picked box in the preview: arrow keys move it. */
      move: "Move the card",
      showLabel: "Show",
      parts: {
        name: "Name",
        results: "Last games",
        winRate: "Win rate",
        streak: "Best streak",
        diff: "+/−",
        title: "Title",
        date: "Date",
      },
      reset: "Reset layout",
    },
    groupFileName: "paddleline-standings.png",
    /** Each image's file name when the standings take more than one (T9.1). */
    groupPageFileName: (n: number) => `paddleline-standings-${n}.png`,
    /** A file name safe on every phone: lowercase letters, digits and dashes. */
    playerFileName: (name: string) => {
      const slug = name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      return `paddleline-${slug || "player"}.png`;
    },
  },
  handoff: {
    bad: "This link doesn’t work. Ask the venue for a new one.",
    expired:
      "This live stack has ended or expired. Ask the venue for a new link.",
    failed:
      "Couldn’t open the venue’s stack. Check your connection, then open the link again.",
    ask: "A session is already running on this device. Replace it with the venue’s stack?",
    replace: "Replace it",
    keep: "Keep my session",
    venueOf: (name: string) => `Open play at ${name}`,
  },
  /** T12.6: opening a co-host link. */
  cohost: {
    opening: "Opening the live session…",
    bad: "This co-host link doesn’t work. Ask for a new one.",
    ended:
      "This live session has ended or expired. Ask the organizer for a new link.",
    notStarted:
      "This session isn’t online yet. Wait a minute, then open the link again.",
    cannotHost:
      "This session can’t be run from a second device. It’s too long, or the organizer’s page is out of date: ask them to reload it, then open the link again.",
    failed:
      "Couldn’t open the live session. Check your connection, then open the link again.",
    ask: "A session is already running on this device. Open the live one in its place?",
    askNote: "The session on this device will be cleared.",
    askLiveNote:
      "The session on this device is live too. Its players’ link stays up, but this device can’t update it any more.",
    replace: "Open the live session",
    keep: "Keep my session",
    /** Inside Messenger, Facebook or Instagram (the user's call, 2026-12-31). */
    inApp: {
      label: "Open in Safari or Chrome",
      note: "You’re in this app’s own browser, and the session stays in it. To run it in Safari or Chrome, copy the link and paste it there.",
      close: "Close",
    },
  },
  live: {
    goLive: "Go live",
    goLiveIntro:
      "Players open a link or scan a QR code on their own phones and see the board update live. They can’t change anything.",
    checking: "Quick check that you’re a person, then the link appears.",
    checkFailed:
      "The check didn’t load. Turn off anything that blocks it, then try again.",
    playersTitle: "For players",
    linkLabel: "Link for players",
    qrLabel: "QR code for the link",
    copyLink: "Copy link",
    copied: "Link copied.",
    copyFailed: "Couldn’t copy. Select the link and copy it by hand.",
    /** Opens the phone's share sheet (T12.6). */
    sendLink: "Send link",
    sendFailed: "Couldn’t open the share sheet. Copy the link instead.",
    /** T12.6: the second link, for someone who helps run the session. */
    cohost: {
      title: "For a co-host",
      add: "Add a co-host",
      note: "Anyone with this link can run the session with you: keep score, change the line, even end it. It works until the session ends and can’t be taken back, so send it only to people you trust.",
      linkLabel: "Link for a co-host",
    },
    sending: "Going live…",
    status: {
      label: "Live status",
      live: "Live",
      reconnecting: "Reconnecting…",
      stopped: "Stopped",
    },
    stopped: {
      ended:
        "The session has ended. The players’ link shows the final standings.",
      forbidden:
        "Another device took over this live stack. This device can’t update it any more.",
      not_found:
        "This live stack has ended or expired. Start it again with Go live.",
      limit_reached:
        "This live stack reached its update limit. Start it again with Go live.",
      too_large:
        "The board is too big to share live. Changes are kept on this device.",
      invalid_snapshot:
        "The board couldn’t be shared. Changes are kept on this device.",
      cannot_follow:
        "Another host carries on from here. This device can’t follow: the session is too long to run from two devices, or their page is out of date.",
    },
    errors: {
      unavailable: "Going live is off right now. The board keeps working.",
      bot_check_failed: "The check didn’t pass. Try again.",
      invalid_input: "Check the title and courts, then try again.",
      busy: "Too many live stacks right now. Try again later.",
      server_error: "Something went wrong. Try again.",
      unknown: "Something went wrong. Try again.",
    },
  },
  /** The player view at /paddle-stack/live/<code> (T6.4): view-only, on the players' own phones. */
  viewer: {
    heading: "Live stack",
    loading: "Loading the board…",
    notFound: "This stack has ended. Ask the organizer for a new link.",
    error: "Couldn’t load the board. Check your connection, then reload.",
    reload: "Reload",
    notStarted: "The board appears here as soon as the organizer starts it.",
    viewOnly: "View only: the organizer runs the board.",
    live: "Live",
    polling: "Reconnecting… checking for changes every 15 seconds.",
    endedNote: "This session has ended.",
    lastUpdated: "Last updated",
    statusLabel: "Live status",
    bookCourt: "Book a court",
    ownStack: "Run your own open play with PaddleLine, free.",
    ownStackLink: "Open PaddleLine",
    /** Where the player holding the phone stands (T10.6a). */
    me: {
      label: "Your place",
      ask: "Which one are you?",
      askHint: "Pick your name to see where you stand. It stays on this phone.",
      pickLabel: "Your name",
      pickPrompt: "Pick your name",
      show: "Show my place",
      change: (name: string) => `Not ${name}? Change the name`,
      you: (name: string) => `${name}, you’re`,
      onCourt: (court: number) => `on Court ${court}`,
      teams: (partners: string[], against: string[]) =>
        `${partners.length ? `With ${partners.join(" & ")}, against` : "Against"} ${against.join(" & ")}.`,
      inLine: (place: number) => `${ordinal(place)} in line`,
      ahead: (games: number) =>
        games === 0
          ? "You’re in the next game."
          : games === 1
            ? "One game goes on before yours."
            : `${games} games go on before yours.`,
      /** Formats where results or levels decide who goes on next, so no number of games. */
      lineOnly: "Who goes on next isn’t settled yet, so stay close.",
      onBreak: "on a break",
      onBreakHint: "Tell the organizer when you’re back.",
      waiting: "waiting",
      waitingHint: "The board picks the next games, so stay close.",
    },
    games: {
      title: "Your games today",
      empty: "Your games show here as you play them.",
      record: (won: number, lost: number) => `${won} won, ${lost} lost`,
      with: (names: string) => `with ${names}`,
      against: (names: string) => `against ${names}`,
      won: "Won",
      lost: "Lost",
    },
    fullStandings: "Full standings",
    /** The player's own card (T6.5, T10.6a), for the name this phone picked or picks now. */
    myCard: {
      button: "Make my card",
      pickTitle: "Whose card?",
      make: "Make the card",
    },
  },
  restart: "Start over",
  restartConfirm: "Start over? This clears the players and scores.",
  /** T12.5: while the session is live. */
  restartLiveConfirm:
    "Start over on this device? The live session isn’t ended: any co-hosts and the players’ phones carry on. To end it for everyone, use End session.",
  storageNote:
    "This browser can’t save the session, so keep this tab open until you’re done.",
  venueCta: {
    title: "Run a venue?",
    body: "Plotline gives your venue its own booking page, free. Players book and pay you directly.",
    link: "Get your venue online",
    /** The landing page's contact form (`contactAnchor` in ./site; not imported, to keep this module out of the first load). */
    href: "/#contact",
  },
  /** Under the tool (T5.6): how to run open play with it. Format titles match `formats[].label`. */
  guide: {
    title: "How to run open play with PaddleLine",
    sections: [
      {
        title: "Paste your list",
        body: "Copy the sign-up list from your Reclub or Messenger group and paste it into Players. Numbers like “1.” and repeated names are dropped. Tap a name to set a level (Beginner, Intermediate or Advanced), for the formats that match by skill. Pick your courts and a rotation, then start. Late arrivals go in with Add players.",
      },
      {
        title: "Singles, doubles and pairs",
        body: "Pick Singles for one player a side or Doubles for two. In doubles the board makes new teams from the line, and you can lock any two players as a pair, on the start screen or on the board: a pair plays together as one team, and queues, rests and leaves together. Tap the pair, in the line or on a break, to unlock it. Americano and Mexicano change partners, so they have no pairs. Rotations that don’t fit your choice are hidden.",
      },
      {
        title: "Fair rotation",
        body: "The next in line take the open court, and when their game ends they all go to the back of the line. In doubles, partners change from game to game. Everyone plays about the same number of games, whoever wins.",
      },
      {
        title: "Winners stay, split up",
        body: "The winners keep the court but play against each other, each with a new partner from the line. After two wins in a row they go off too, so nobody holds a court all night. Doubles only.",
      },
      {
        title: "Americano (Round Robin) and Mexicano",
        body: "Both change partners, and the players with the fewest games go on first. Americano (Round Robin) gives everyone a new partner every game for as long as the numbers allow, and mixes the whole line to do it, so now and then someone plays two games in a row. Mexicano matches the four by the standings, 1st and 4th against 2nd and 3rd, so games stay close. Both mix best with a few players waiting: with nobody waiting, the same four go back on. Each player keeps their own wins, losses and points.",
      },
      {
        title: "Skill groups and Winners vs Losers",
        body: "Skill groups puts players of the same level on court together; players with no level fit any group, and nobody waits forever. Winners vs Losers sends winners to play winners and losers to play losers.",
      },
      {
        title: "Keeping score, and changes on the night",
        body: "With Points, tap the side that won when a game ends, then what the other side scored; Other score takes any other result (the winner needs 11 or more). For short or timed games pick Winner only: one tap and it’s done. Tapped the wrong side? Undo takes it back. Add a court opens another one. To close one, tap the dots on it, then Close court: any court can go, the others keep their numbers, and one with a game on closes when that game ends. If a player has to stop, Replace a player, in the court’s menu, swaps in someone from the line. In Fair rotation, Skill groups and Winners vs Losers, Fixed match sets up a game you choose; it waits for its turn in the line.",
      },
      {
        title: "Let players follow, and share the work",
        body: "Go live gives you a link for your group chat, and Send link opens your phone’s share sheet: players pick their name on their own phone and see which court they’re on or where they stand while they wait. To share the work, open Live and tap Add a co-host: whoever has that second link can run the session with you, from their own phone, until it ends, so send it only to people you trust.",
      },
      {
        title: "Standings, recap and cards",
        body: "The standings rank by wins, then Win %, and show each player’s last five games. End session shows the top three, the highlights and every game, on your screen and on the link. There, a player who picks their own name also sees their games and stats, such as their best partner and best win streak. Tap a name in the standings to make that player a card for their story: choose the font, the court or your own photo, and in most layouts how see-through the card is. Tap the card to see it full screen, with Save and Share; on a phone, press and hold it there to save it to your photos.",
      },
      {
        title: "Put the courts on a TV",
        body: "Connect a laptop or tablet to a TV facing the courts and use TV mode, or open the TV board in a new window and keep scoring in this one. Turn on call-outs and the device announces each court and its names.",
      },
    ],
  },
  faq: {
    title: "Questions organizers ask",
    items: [
      {
        q: "Is it free? Do players need an account?",
        a: "It’s free, and nobody needs an account or an app. The organizer runs it, alone or with co-hosts; players watch the board, listen for their names or follow the live link.",
      },
      {
        q: "Which rotation should I pick?",
        a: "Fair rotation for a relaxed night where everyone plays the same. Skill groups or Mexicano when levels vary and you want close games. Americano (Round Robin) to mix partners. Winners stay or Winners vs Losers for a competitive crowd.",
      },
      {
        q: "Where is my session saved? Can I use more than one phone?",
        a: "In this browser on this device: a refresh or a closed tab picks up where you left off, and nothing is sent to us unless you go live or a venue opens the stack for you, which puts the board online for a day so players can follow it. To run it from more than one phone, go live and add a co-host: every phone then changes the same board. A TV window on the same device follows it.",
      },
      {
        q: "What if someone takes a break or leaves early?",
        a: "Tap their name in the line. Take a break skips their turns until you put them back in line. Leaves for the day takes them out of the line and the standings. If they stop in the middle of a game, open the court’s menu and tap Replace a player: someone from the line takes over.",
      },
    ],
  },
};
