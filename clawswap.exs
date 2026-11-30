# clawswap's settings for the dev environment: https://github.com/cbishopvelti/clawswap
# `clawswap up` in this folder opens one zellij/tmux session with the three dev servers, and a switch to
# another branch stops them, checks it out, runs the steps below for what changed, and starts them again.
# Keys: https://cbishopvelti.github.io/clawswap/configuration.html
[
  name: "oas",

  # What a switch stops and starts again, each in its own pane.
  servers: [
    phx: [command: "iex -S mix phx.server", port: 4000, match: ~r/phx\.server/],
    # BROWSER=none: create-react-app would otherwise open a new browser tab on every restart.
    admin: [command: "BROWSER=none npm run start", cwd: "oas-web", port: 3999],
    public: [command: "BROWSER=none npm run start", cwd: "oas-web-public", port: 3998]
  ],

  # Left running across switches: an empty shell at the repo's root.
  panes: [shell: []],

  # What a switch runs when these files changed, in this order (all of them on the first `clawswap up`).
  steps: [
    [name: "deps", label: "mix deps.get", when: ["mix.exs", "mix.lock"], run: "mix deps.get"],
    [name: "migrate", label: "mix ecto.migrate", when: "priv/repo/migrations/", run: "mix ecto.migrate"],
    # npm ci, not npm install: it installs exactly what package-lock.json says and never rewrites it, so the
    # checkout stays clean (a switch refuses uncommitted changes).
    [
      name: "npm-admin",
      label: "npm ci (admin)",
      when: ["oas-web/package.json", "oas-web/package-lock.json"],
      run: "npm ci",
      cwd: "oas-web"
    ],
    [
      name: "npm-public",
      label: "npm ci (public)",
      when: ["oas-web-public/package.json", "oas-web-public/package-lock.json"],
      run: "npm ci",
      cwd: "oas-web-public"
    ]
  ]
]
