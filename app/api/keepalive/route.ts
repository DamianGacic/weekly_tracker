/** Requested by the server itself to stay awake a while after the last visit (see proxy.ts). */
export function GET() {
  return new Response(null, { status: 204 });
}
