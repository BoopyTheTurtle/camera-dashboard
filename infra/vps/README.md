# VPS setup

How to take a fresh server from nothing to a running stack. Four scripts do the work:

| Script | Runs on | Does |
| --- | --- | --- |
| `bootstrap.sh` | the server, as root, once | Updates, Docker, a `camdash` user, key-only SSH, firewall |
| `deploy.sh` | your PC | Copies a committed version of the project to the server and starts the stack |
| `init-env.sh` | the server, once | Writes the settings file with freshly generated secrets |
| `stack.sh` | the server | Starts, stops, and inspects the stack |

Run the PC-side commands in **Git Bash**, from the repository root. PowerShell will not
do: it lacks `ssh-copy-id`, it cannot feed a script to `ssh` with `<`, and it cannot run
`deploy.sh`. To turn a PowerShell window into Git Bash:

```bash
& "C:\Program Files\Git\bin\bash.exe" --login -i
```

Replace `SERVER_IP` and `cam.example.com` with your own values.

## 1. Rent the server

Any EU provider works. The stack needs 2 vCPUs, 4 GB of RAM, Ubuntu 24.04, an x86 CPU,
and a public IPv4 address. The server forwards encrypted video and never re-encodes it,
so that is ample for ten cameras.

On [Hetzner Cloud](https://www.hetzner.com/cloud/), choose these when creating the server:

| Setting | Choose | Why |
| --- | --- | --- |
| Location | Helsinki | Closest to Latvia; also the cheapest EU location on the price list |
| Image | Ubuntu 24.04 | What `bootstrap.sh` supports |
| Type | Shared vCPU, [Cost-Optimized](https://www.hetzner.com/cloud/cost-optimized/), **CX23** | 2 vCPUs (Intel/AMD), 4 GB, 40 GB disk, 20 TB traffic |
| Networking | Public IPv4 **and** IPv6 | Phones need IPv4; the listed price includes it |
| SSH key | Add your public key | The bootstrap refuses to run without one |
| Backups, volumes | None | The server holds nothing worth backing up yet |

Hetzner listed the CX23 at €5.99 a month before VAT on November 12, 2026, billed by the
hour. Cost-Optimized servers run on older hardware in limited numbers, so the Console may
show none in stock. The fallback is the
[Regular Performance](https://www.hetzner.com/cloud/regular-performance/) **CPX22**: the
same 2 vCPUs and 4 GB on newer AMD hardware, listed at €16.99 a month in Helsinki. Pass
over the Arm types (CAX): the stack is built and tested on x86 only.

If you have no SSH key yet, create one first. Press Enter at the question about where to
save it, so it lands in the default place, then set a passphrase:

```bash
ssh-keygen -t ed25519 -C "camera-dashboard"
```

Typing a name at that first question saves the key into the current folder instead, where
SSH will not find it and git might. The public half of a correctly placed key is
`~/.ssh/id_ed25519.pub`; paste its contents into the provider's form.

Some providers, Contabo among them, hand out a root password and take no key at order
time. Copy your key to the server yourself, typing that password once:

```bash
ssh-copy-id root@SERVER_IP
```

## 2. Point the domain at it

Add three DNS records of type A, each pointing at the server's IPv4 address:

| Name | Type | Value |
| --- | --- | --- |
| `app.cam.example.com` | A | `SERVER_IP` |
| `livekit.cam.example.com` | A | `SERVER_IP` |
| `turn.cam.example.com` | A | `SERVER_IP` |

`cam.example.com` here is the stack's base domain. It can be a domain of its own or a
subdomain of one you already hold. Wait until all three names resolve before step 5, or the
certificate requests fail:

```bash
nslookup app.cam.example.com
```

A computer that looked a name up before the record existed remembers that it was missing,
sometimes for an hour. If a name you just created fails to resolve on your PC while the
others work, check it through a public resolver before doubting the record:

```bash
curl "https://dns.google/resolve?name=turn.cam.example.com&type=A"
```

## 3. Prepare the server

```bash
ssh root@SERVER_IP 'bash -s' < infra/vps/bootstrap.sh
```

The script updates the system and switches on automatic security updates; installs
Docker; creates the `camdash` user with your SSH key; turns off password logins; and
enables a firewall that admits only the ports the stack uses. It checks that its SSH
changes took effect and stops if they did not. It is safe to run again.

Confirm that the new user can log in **before** closing root's access:

```bash
ssh camdash@SERVER_IP 'docker --version && sudo -n true && echo OK'
```

Then close root's SSH access:

```bash
ssh camdash@SERVER_IP 'sudo bash -s -- --disable-root-ssh' < infra/vps/bootstrap.sh
```

If the first run reports that a reboot is required, run `ssh camdash@SERVER_IP sudo reboot`
and wait a minute.

## 4. Copy the project and create its settings

```bash
infra/vps/deploy.sh camdash@SERVER_IP
```

The first deploy copies the project and then stops, because the settings file does not
exist yet. Create it once, with your base domain:

```bash
ssh camdash@SERVER_IP /opt/camdash/app/infra/vps/init-env.sh cam.example.com
```

This writes `/opt/camdash/.env`, readable by `camdash` alone, with a new LiveKit key and
secret and a new dev access token. The secrets are generated on the server and stay there.

## 5. Start the stack

```bash
infra/vps/deploy.sh camdash@SERVER_IP
```

The first build takes several minutes. On its first start Caddy requests three public
certificates. Then check the stack from your PC:

```bash
python infra/compose/smoke_test.py --public cam.example.com
```

In public mode the smoke test resolves each name through DNS and verifies every
certificate, so a pass also proves that DNS and the certificates are right. To include
the token checks, set `CAMDASH_DEV_ACCESS_TOKEN` in your shell to the server's value
first.

## Day to day

| Task | Command |
| --- | --- |
| Deploy a new version | `infra/vps/deploy.sh camdash@SERVER_IP` |
| Stop the stack | `ssh camdash@SERVER_IP /opt/camdash/app/infra/vps/stack.sh down` |
| Start it again | `ssh camdash@SERVER_IP /opt/camdash/app/infra/vps/stack.sh up` |
| See what is running | `ssh camdash@SERVER_IP /opt/camdash/app/infra/vps/stack.sh ps` |
| Follow the logs | `ssh camdash@SERVER_IP /opt/camdash/app/infra/vps/stack.sh logs` |
| Show the access token | `ssh camdash@SERVER_IP grep CAMDASH_DEV_ACCESS_TOKEN /opt/camdash/.env` |

**Stop the stack between tests.** Until Phase 2 adds logins, the dev access token is the
only lock: whoever holds it can join any room. Stopping keeps the certificates, so the
next start is quick.

`deploy.sh` sends exactly what git has committed. Uncommitted changes and ignored files,
such as a local `.env`, never leave your PC, and the server needs no access to GitHub. The
previous copy stays on the server as `/opt/camdash/app.old`.

## Check a packet capture

A capture taken on the server shows what an observer on the network sees. Take one during
a live session and let `capture_check.py` classify every packet.

1. Install `tcpdump` on the server, once:

   ```bash
   ssh camdash@SERVER_IP 'sudo apt-get install -y -q tcpdump'
   ```

2. Start a camera. Then capture 45 seconds, and join the dashboard while the capture runs,
   so that it includes the connection setup:

   ```bash
   mkdir -p ~/camdash-capture
   ssh camdash@SERVER_IP 'IF=$(ip route show default | awk "{print \$5; exit}"); sudo timeout 45 tcpdump -i "$IF" -U -w - "udp port 7882 or udp port 3478 or tcp port 7881 or tcp port 443 or tcp port 80"' > ~/camdash-capture/session.pcap
   ```

   The capture streams to your PC and leaves no file on the server.

3. Analyse it:

   ```bash
   python infra/vps/capture_check.py ~/camdash-capture/session.pcap
   ```

A clean result reads as follows: every media packet is STUN, DTLS, SRTP, or SRTCP; each
stream's count of distinct first bytes matches the count expected of random data; every
connection on port 443 opens with a TLS handshake; and the only marker found is `livekit`,
inside the host name that a TLS handshake sends in the clear.

**The capture proves half the claim.** SRTP encrypts media between each device and the
server whether or not the media is also encrypted end to end, so a clean capture shows
only that nothing readable crosses the network. The proof that the server itself cannot
read media is a viewer without the key: join the dashboard with a wrong passphrase, and
the tile must report **Cannot decrypt**. Record both results together.

Keep captures out of git; `.gitignore` excludes `*.pcap`. A capture holds the addresses of
every device in the session.

## What the bootstrap changes

| Area | Change |
| --- | --- |
| Packages | Full upgrade; automatic security updates on, automatic reboots off |
| Docker | Installed from Docker's own repository; container logs capped at 30 MB each |
| Users | `camdash`, in the `docker` group, with passwordless sudo and root's SSH keys |
| SSH | Keys only; root login by key at first, then off after `--disable-root-ssh` |
| Firewall (ufw) | Deny incoming by default; allow the ports below |
| Kernel | Larger UDP buffer limits, as LiveKit asks |

| Port | Purpose |
| --- | --- |
| 22/tcp | SSH, rate-limited |
| 80/tcp | Certificate challenge, redirect to HTTPS |
| 443/tcp | HTTPS, signalling, TURN over TLS |
| 7882/udp | WebRTC media |
| 7881/tcp | WebRTC over TCP (fallback) |
| 3478/udp | TURN over UDP (fallback) |

Docker publishes container ports past ufw. The stack publishes exactly the ports in this
table, so the two agree; ufw guards everything else on the host. A provider firewall, such
as Hetzner's, can repeat the same rules as a second layer.

Membership of the `docker` group amounts to root, which is why `camdash` also gets
passwordless sudo: the SSH key is the one thing to protect. Give it a passphrase.

## Tested, and not yet tested

Tested in an Ubuntu 24.04 container, with `systemctl` stubbed out:

- `bootstrap.sh` refuses to run when root has no SSH key; it then runs to the end, three
  times over, with no duplicate firewall rules, and `--disable-root-ssh` leaves `camdash`
  as the only user SSH admits;
- `deploy.sh` copies only committed files and swaps the old copy aside;
- `init-env.sh` rejects a bad domain, writes a file only `camdash` can read, and refuses
  to overwrite it;
- the compose file validates against the generated settings.

Run for real on November 13, 2026, on a Contabo VPS: the bootstrap, the first deploy,
`init-env.sh`, and the build and start of the stack all worked on their first use, and
Caddy obtained public certificates for all three names.

Not yet confirmed:

- the `--disable-root-ssh` step on that server;
- a reboot followed by the stack coming back by itself;
- the last open check in [infra/compose/README.md](../compose/README.md), TURN relaying.

Phase 8 adds what a long-lived production server needs beyond this: an intrusion-blocking
agent, encrypted secrets, backups, and monitoring.
