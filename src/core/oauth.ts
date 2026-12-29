import { jwtVerify, type JWTVerifyGetKey, type JWTPayload } from "jose";

type Policy = { issuer: string; resource: string; verify: JWTVerifyGetKey };
type Access = { status: 401 | 403 } | {
  status: 200;
  token: string;
  payload: JWTPayload & { scope: string; sub: string };
};

// Application adapters still enforce resource ACLs and business consent.
export async function verifyBearer(
  authorization: string | undefined, policy: Policy, requiredScope: string,
): Promise<Access> {
  const token = /^Bearer ([^\s]+)$/i.exec(authorization ?? "")?.[1];
  if (!token) return { status: 401 };
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, policy.verify, {
      issuer: policy.issuer, audience: policy.resource, algorithms: ["RS256", "ES256"],
      requiredClaims: ["exp", "sub"], typ: "at+jwt",
    }));
  } catch { return { status: 401 }; }
  const { scope, sub } = payload;
  if (!requiredScope || typeof scope !== "string" || !scope.split(" ").includes(requiredScope) ||
      typeof sub !== "string" || !sub || payload.cnf !== undefined) return { status: 403 };
  return { status: 200, token, payload: { ...payload, scope, sub } };
}
