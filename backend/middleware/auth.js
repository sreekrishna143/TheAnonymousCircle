import jwt from 'jsonwebtoken';

export default function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ message: 'Missing Authorization header' });

  const token = authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'Missing token' });

  try {
    const secret = req.app.locals.JWT_SECRET || 'change_this_secret';
    const payload = jwt.verify(token, secret);
    req.user = payload; // { id, email }
    return next();
  } catch (err) {
    return res.status(401).json({ message: 'Invalid token' });
  }
}
