// Stand-in for `webrtc-polyfill` on Android: its native backend (node-datachannel) has no Android build.
// simple-peer sees no RTCPeerConnection, sets WEBRTC_SUPPORT=false, and WebTorrent sticks to TCP/UDP peers + DHT.
export const RTCPeerConnection = undefined
export const RTCSessionDescription = undefined
export const RTCIceCandidate = undefined
export default {}
