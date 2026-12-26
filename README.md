# Mac bootstrap

macOS setup with mise.

## Install Command Line Tools

```sh
xcode-select --install
```

Wait for installation to finish before continuing.

## Install mise

```sh
curl -fsSL https://mise.run | sh
export PATH="$HOME/.local/bin:$PATH"
```

## Bootstrap

```sh
mise bootstrap --from https://github.com/totr/mac-bootstrap.git
```

## ODIN for OpenCode

To install the [ODIN agents, commands, skills and Yggdrasil panel](opencode/odin/README.md),
run this from the repository root:

```sh
mise run setup-odin
```

## AI server (optional)

For a Mac mini or Mac Studio used as a remotely accessed AI server, follow the
[manual setup](AI-SERVER.md).

## Upgrade installed tools

```sh
mise bootstrap --from https://github.com/totr/mac-bootstrap.git --update --upgrade
```
