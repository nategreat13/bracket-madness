import { Request, Response, NextFunction } from "express";
import { auth } from "../firebase";

declare global {
  namespace Express {
    interface Request {
      uid?: string;
      authEmail?: string;
      testMode?: boolean | string;
    }
  }
}

export interface AuthenticatedRequest extends Request {
  uid: string;
  authEmail?: string;
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or malformed Authorization header" });
    return;
  }

  const idToken = header.split("Bearer ")[1];
  try {
    const decoded = await auth.verifyIdToken(idToken);
    req.uid = decoded.uid;
    req.authEmail = decoded.email;
    const testHeader = req.headers["x-test-mode"];
    if (testHeader === "true") {
      req.testMode = true;
    } else if (typeof testHeader === "string" && testHeader) {
      req.testMode = testHeader;
    }
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}
