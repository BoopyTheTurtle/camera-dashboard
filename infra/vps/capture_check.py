"""Classify every packet in a capture taken on the VPS and look for plaintext.

Standard library only. Take a capture as `infra/vps/README.md` describes, then run:

    python infra/vps/capture_check.py session.pcap

The script reads a classic pcap file (Ethernet, Linux cooked, or raw IP) and reports, for
each port the stack publishes: what kind of packet each one is; whether media packets look
like SRTP, whose payloads are uniformly random, or like plain RTP, whose payloads start
with a handful of byte values; whether TLS connections open with a TLS handshake; and
whether any plaintext marker appears.

What it cannot show: SRTP hides the payload from the wire whether or not the media is also
encrypted end to end. A clean result proves that nothing readable crosses the network. The
proof that the server itself cannot read media is a viewer without the key decoding
nothing, which the dashboard's browser tests and a wrong passphrase both demonstrate.
"""

import math
import struct
import sys
from collections import Counter, defaultdict
from collections.abc import Iterator

MEDIA_UDP, MEDIA_TCP, TURN_UDP, HTTPS, HTTP = 7882, 7881, 3478, 443, 80
STUN_COOKIE = b"\x21\x12\xa4\x42"
# Strings that appear only when something travels unencrypted. Each is five bytes or
# longer, so megabytes of random data will not match one by chance.
MARKERS = [
    b"HTTP/1.",
    b"GET /",
    b"POST /",
    b"Sec-WebSocket",
    b"eyJhbGciOi",  # the start of any JWT, such as a LiveKit join token
    b"passphrase",
    b"access_token",
    b"livekit",
]

Transport = tuple[str, bytes, int, bytes, int, bytes]


def read_pcap(path: str) -> Iterator[tuple[int, bytes, int]]:
    """Yield (link type, captured bytes, original length) for each packet."""
    with open(path, "rb") as handle:
        header = handle.read(24)
        magic = header[:4]
        if magic in (b"\xd4\xc3\xb2\xa1", b"\x4d\x3c\xb2\xa1"):
            endian = "<"
        elif magic in (b"\xa1\xb2\xc3\xd4", b"\xa1\xb2\x3c\x4d"):
            endian = ">"
        else:
            raise SystemExit("not a classic pcap file; capture with `tcpdump -w`")
        linktype = struct.unpack(endian + "I", header[20:24])[0] & 0x0FFFFFFF
        while len(record := handle.read(16)) == 16:
            _, _, captured, original = struct.unpack(endian + "IIII", record)
            data = handle.read(captured)
            if len(data) < captured:
                return
            yield linktype, data, original


def ip_packet(linktype: int, frame: bytes) -> bytes | None:
    """Strip the link-layer header; None when the frame carries no IP packet."""
    if linktype in (101, 228, 229):  # raw IP
        return frame
    if linktype == 1 and len(frame) >= 14:  # Ethernet, with optional VLAN tags
        ethertype, offset = struct.unpack("!H", frame[12:14])[0], 14
        while ethertype in (0x8100, 0x88A8) and len(frame) >= offset + 4:
            ethertype = struct.unpack("!H", frame[offset + 2 : offset + 4])[0]
            offset += 4
    elif linktype == 113 and len(frame) >= 16:  # Linux cooked, version 1
        ethertype, offset = struct.unpack("!H", frame[14:16])[0], 16
    elif linktype == 276 and len(frame) >= 20:  # Linux cooked, version 2
        ethertype, offset = struct.unpack("!H", frame[0:2])[0], 20
    elif linktype in (1, 113, 276):
        return None
    else:
        raise SystemExit(f"unsupported link type {linktype}")
    return frame[offset:] if ethertype in (0x0800, 0x86DD) else None


def transport(packet: bytes) -> Transport | None:
    """Return (protocol, source, source port, destination, destination port, payload)."""
    if not packet:
        return None
    version = packet[0] >> 4
    if version == 4 and len(packet) >= 20:
        header_length = (packet[0] & 0x0F) * 4
        total = struct.unpack("!H", packet[2:4])[0]
        if struct.unpack("!H", packet[6:8])[0] & 0x1FFF:
            return None  # a later fragment carries no transport header
        protocol, source, destination = packet[9], packet[12:16], packet[16:20]
        body = packet[header_length:total] if total >= header_length else packet[header_length:]
    elif version == 6 and len(packet) >= 40:
        protocol, source, destination = packet[6], packet[8:24], packet[24:40]
        body = packet[40 : 40 + struct.unpack("!H", packet[4:6])[0]]
    else:
        return None
    if protocol == 17 and len(body) >= 8:
        sport, dport = struct.unpack("!HH", body[:4])
        return "udp", source, sport, destination, dport, body[8:]
    if protocol == 6 and len(body) >= 20:
        sport, dport = struct.unpack("!HH", body[:4])
        return "tcp", source, sport, destination, dport, body[(body[12] >> 4) * 4 :]
    return None


def classify_udp(payload: bytes) -> str:
    """Name a packet on a WebRTC port by its first byte (RFC 7983)."""
    if not payload:
        return "empty"
    first = payload[0]
    if first < 4 and len(payload) >= 20 and payload[4:8] == STUN_COOKIE:
        return "STUN"
    if 20 <= first <= 63:
        return "DTLS"
    if 64 <= first <= 79:
        return "TURN channel data"
    if 128 <= first <= 191 and len(payload) >= 12:
        return "SRTCP or RTCP" if 192 <= payload[1] <= 223 else "SRTP or RTP"
    return "unrecognised"


def rtp_body(payload: bytes) -> bytes:
    """Return what follows the RTP header, its CSRC list, and its header extension."""
    offset = 12 + 4 * (payload[0] & 0x0F)
    if payload[0] & 0x10 and len(payload) >= offset + 4:
        offset += 4 + 4 * struct.unpack("!H", payload[offset + 2 : offset + 4])[0]
    return payload[offset:]


def entropy(counts: Counter[int]) -> float:
    total = sum(counts.values())
    return -sum(n / total * math.log2(n / total) for n in counts.values()) if total else 0.0


def classify_tls_opening(payload: bytes) -> str:
    """Judge the first client data seen on a port 443 connection."""
    is_tls = len(payload) > 2 and payload[1] == 0x03
    if is_tls and payload[0] == 0x16:
        return "opens with a TLS handshake"
    if is_tls and payload[0] in (0x14, 0x15, 0x17):
        return "open before the capture began; a TLS record"
    if any(marker in payload for marker in MARKERS):
        return "PLAINTEXT"
    return "open before the capture began; mid-record"


def main() -> int:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    kinds: defaultdict[str, Counter[str]] = defaultdict(Counter)
    payload_bytes: Counter[str] = Counter()
    first_bytes: defaultdict[int, Counter[int]] = defaultdict(Counter)  # keyed by SSRC
    body_bytes: Counter[int] = Counter()
    tls_openings: dict[tuple[bytes, int, bytes, int], str] = {}
    marker_hits: defaultdict[str, Counter[str]] = defaultdict(Counter)
    media_packets = truncated = total = 0

    for linktype, frame, original in read_pcap(sys.argv[1]):
        total += 1
        truncated += original > len(frame)
        packet = ip_packet(linktype, frame)
        parsed = transport(packet) if packet else None
        if not parsed:
            kinds["other"]["not TCP or UDP"] += 1
            continue
        protocol, source, sport, destination, dport, payload = parsed
        ports = {sport, dport}
        segment = "segment" if payload else "TCP control (no payload)"
        if protocol == "udp" and MEDIA_UDP in ports:
            label, kind = f"udp/{MEDIA_UDP} media", classify_udp(payload)
            body = rtp_body(payload) if kind == "SRTP or RTP" else b""
            if body:
                media_packets += 1
                first_bytes[struct.unpack("!I", payload[8:12])[0]][body[0]] += 1
                body_bytes.update(body)
        elif protocol == "udp" and TURN_UDP in ports:
            label, kind = f"udp/{TURN_UDP} TURN", classify_udp(payload)
        elif protocol == "tcp" and HTTPS in ports:
            label = f"tcp/{HTTPS} HTTPS, signalling, TURN over TLS"
            kind = "TLS segment" if payload else segment
            flow = (source, sport, destination, dport)
            if payload and dport == HTTPS and flow not in tls_openings:
                tls_openings[flow] = classify_tls_opening(payload)
        elif protocol == "tcp" and MEDIA_TCP in ports:
            label, kind = f"tcp/{MEDIA_TCP} media over TCP", segment
        elif protocol == "tcp" and HTTP in ports:
            label, kind = f"tcp/{HTTP} HTTP (redirect only)", segment
        else:
            label, kind = f"{protocol}/{min(ports)} unexpected port", "packet"
        kinds[label][kind] += 1
        payload_bytes[label] += len(payload)
        for marker in MARKERS:
            if marker in payload:
                marker_hits[label][marker.decode()] += 1

    cut = f"; the capture's snap length truncated {truncated}" if truncated else ""
    print(f"{total} packets read{cut}")
    for label in sorted(kinds):
        count = sum(kinds[label].values())
        print(f"\n{label}: {count} packets, {payload_bytes[label]} payload bytes")
        for kind, number in kinds[label].most_common():
            print(f"    {number:>8}  {kind}")

    print(f"\nMedia packets on udp/{MEDIA_UDP}: {media_packets} in {len(first_bytes)} streams")
    if media_packets:
        print(f"    byte entropy of all media bodies: {entropy(body_bytes):.4f} bits per byte")
        print("    first body byte per stream (SRTP: random; plain VP8: a handful of values)")
        print("      stream     packets  distinct  expected if random  most common")
        streams = sorted(first_bytes.items(), key=lambda item: -sum(item[1].values()))
        for ssrc, counts in streams:
            packets = sum(counts.values())
            expected = 256 * (1 - (255 / 256) ** packets)
            share = max(counts.values()) / packets
            print(
                f"      {ssrc:08x} {packets:>8} {len(counts):>9} {expected:>19.0f} {share:>12.1%}"
            )

    print(f"\nConnections on tcp/{HTTPS}: {len(tls_openings)}")
    for verdict, number in Counter(tls_openings.values()).most_common():
        print(f"    {number:>8}  {verdict}")

    print("\nPlaintext markers:")
    if not marker_hits:
        print("    none on any port")
    for label in sorted(marker_hits):
        expected_here = label.startswith(f"tcp/{HTTP} ")
        note = "expected: port 80 only redirects" if expected_here else "inspect this"
        print(f"    {label}: {dict(marker_hits[label])}  ({note})")
    print(
        "\nA TLS handshake names its server in the clear, so `livekit` inside the host name"
        "\nof a handshake is expected. Any other marker off port 80 is real plaintext."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
