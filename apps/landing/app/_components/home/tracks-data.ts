// What each track takes, in the words of the public guides (content/docs/projects.md and tracks.md): a line on what the work is,
// then the kinds of thing you can ship in it. The homepage Tracks section, the new-project wizard, the Edit dialog and the track
// page all read this list, so the copy stays the same everywhere. `text` is the same thing as one sentence.
export const TRACK_BUILDS = [
  {
    name: "Tools",
    short: "Things developers build with.",
    makes: ["Command-line tools", "Debuggers", "Profilers", "SDKs", "Test and automation tools"],
    text: "Things developers build with: command-line tools, debuggers, profilers, SDKs, test and automation tools.",
  },
  {
    name: "Systems",
    short: "What other software runs on.",
    makes: ["Runtimes", "Databases", "Protocols", "Deploy tools", "Network services"],
    text: "What other software runs on: runtimes, databases, protocols, deploy tools and network services.",
  },
  {
    name: "Compute",
    short: "Graphics, maths and speed.",
    makes: ["Renderers", "Inference engines", "GPU workloads", "Numerical code"],
    text: "Graphics, maths and speed: renderers, inference engines, GPU workloads and numerical code.",
  },
  {
    name: "Hardware",
    short: "Electronics you design and build.",
    makes: ["Circuit boards", "Embedded devices", "Robot parts", "FPGA designs", "Instruments"],
    text: "Electronics you design and build: circuit boards, embedded devices, robot parts, FPGA designs and instruments.",
  },
] as const;

// Apps, games and websites have no track of their own. They fit when there is real engineering inside (projects.md, "What makes a
// project fit?").
export const ANY_SHAPE_NOTE = "Apps, games and websites count too, when you built the hard part yourself.";
