declare module 'dotnet-host' {
  export const dotnet: any;
}
/** Set by the build: true only in the attack test's variant of the run worker. */
declare const GATE: boolean;
