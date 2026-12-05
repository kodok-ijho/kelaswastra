# Private development preview

This optional Go helper gives the KelasWastra preview its own Tailscale device and TCP listener on port 3000. It uses tsnet userspace networking, so it does not require a kernel TUN device or a system-wide VPN installation. Only the registered application listener is forwarded to `http://127.0.0.1:3000`.

The Next.js application must already be running. Build this helper separately; it is not part of the Vercel application build:

```sh
go build -o /tmp/kelaswastra-tailnet .
/tmp/kelaswastra-tailnet --state-dir /path/outside/repository/kelaswastra-tailnet
```

The helper prints a Tailscale login URL when the device is not authenticated. The user must sign in to the same tailnet as the phone and approve the device if required. Only after successful authentication does it print `KELASWASTRA_READY` with the actual private URL. Do not treat a pending login link as a working application URL.

Keep the state directory private (0700) and outside the repository. It contains device credentials. Tailnet access rules still apply. Add the assigned hostname/IP to Next.js `allowedDevOrigins` if needed for development hot reload. Existing application authentication and deployment configuration are separate from this development preview.

To stop the helper, end its process. To remove access permanently, remove the `kelaswastra-preview` device in the user's Tailscale account. The helper does not configure exit-node routing, advertise LAN subnets, or enable public Funnel access.

References: [tsnet](https://tailscale.com/docs/features/tsnet).
