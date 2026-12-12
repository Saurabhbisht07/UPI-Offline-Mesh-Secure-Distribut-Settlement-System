const VirtualDevice = require('./VirtualDevice');

class MeshSimulatorService {
  constructor() {
    this.devices = new Map();
    this.seedDefaultDevices();
  }

  seedDefaultDevices() {
    this.devices.set('phone-sender', new VirtualDevice('phone-sender', false));
    this.devices.set('phone-peer-1', new VirtualDevice('phone-peer-1', false));
    this.devices.set('phone-peer-2', new VirtualDevice('phone-peer-2', false));
    this.devices.set('phone-peer-3', new VirtualDevice('phone-peer-3', false));
    this.devices.set('phone-bridge', new VirtualDevice('phone-bridge', true));
  }

  getDevices() {
    return Array.from(this.devices.values());
  }

  getDevice(id) {
    return this.devices.get(id);
  }

  inject(senderDeviceId, packet) {
    const sender = this.devices.get(senderDeviceId);
    if (!sender) {
      throw new Error(`Unknown device: ${senderDeviceId}`);
    }
    sender.hold(packet);
    console.log(
      `[Mesh] Packet ${packet.packetId.substring(0, 8)} injected at ${senderDeviceId} (TTL=${packet.ttl})`
    );
  }

  gossipOnce(ownerVpa = null) {
    let transfers = 0;
    const deviceList = Array.from(this.devices.values());

    // Snapshot current state before this round
    const snapshot = new Map();
    for (const d of deviceList) {
      snapshot.set(d.getDeviceId(), [...d.getHeldPackets()]);
    }

    for (const src of deviceList) {
      const srcPackets = snapshot.get(src.getDeviceId()) || [];
      for (const pkt of srcPackets) {
        if (ownerVpa && pkt.ownerVpa && pkt.ownerVpa !== ownerVpa) continue;
        if (pkt.ttl <= 0) continue;

        for (const dst of deviceList) {
          if (dst === src) continue;
          if (dst.holds(pkt.packetId)) continue;

          const copy = {
            packetId: pkt.packetId,
            ownerVpa: pkt.ownerVpa || null,
            ttl: pkt.ttl - 1,
            createdAt: pkt.createdAt,
            ciphertext: pkt.ciphertext
          };
          dst.hold(copy);
          transfers++;
        }
      }
    }

    console.log(`[Mesh] Gossip round complete: ${transfers} packet transfers`);
    return {
      transfers,
      deviceCounts: this.snapshotMap(ownerVpa)
    };
  }

  snapshotMap(ownerVpa = null) {
    const map = {};
    for (const d of this.devices.values()) {
      if (!ownerVpa) {
        map[d.getDeviceId()] = d.packetCount();
      } else {
        map[d.getDeviceId()] = d.getHeldPackets().filter((p) => p.ownerVpa === ownerVpa).length;
      }
    }
    return map;
  }

  collectBridgeUploads(ownerVpa = null) {
    const uploads = [];
    for (const d of this.devices.values()) {
      if (!d.hasInternet()) continue;
      for (const pkt of d.getHeldPackets()) {
        if (ownerVpa && pkt.ownerVpa && pkt.ownerVpa !== ownerVpa) continue;
        uploads.push({
          bridgeNodeId: d.getDeviceId(),
          packet: pkt
        });
      }
    }
    return uploads;
  }

  resetMesh() {
    for (const d of this.devices.values()) {
      d.clear();
    }
    console.log('[Mesh] Mesh network state reset.');
  }
}

module.exports = new MeshSimulatorService();
