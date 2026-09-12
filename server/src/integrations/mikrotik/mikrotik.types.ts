export interface RouterStatus {
  reachable: true;
  uptime: string;
  cpuLoad: number;
}
export interface UserStatus {
  exists: boolean;
  enabled: boolean;
  activeSessions: number;
}
export interface CreateNetworkUser {
  username: string;
  password: string;
  profile: string;
}
export interface UpdateNetworkUser {
  profile?: string;
  password?: string;
}
export interface BandwidthUsage {
  rxBitsPerSecond: number;
  txBitsPerSecond: number;
  sampledAt: string;
}
export type NetworkErrorCode =
  | 'NOT_CONFIGURED'
  | 'UNAVAILABLE'
  | 'AUTHENTICATION_FAILED'
  | 'TIMEOUT'
  | 'INVALID_COMMAND'
  | 'NETWORK_FAILURE'
  | 'INVALID_RESPONSE'
  | 'USER_NOT_FOUND'
  | 'CONFLICT'
  | 'DISCONNECTED';
