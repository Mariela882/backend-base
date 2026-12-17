const subscribers = new Map();

export function subscribeToSubject(subjectId, response) {
  const key = Number(subjectId);
  if (!subscribers.has(key)) subscribers.set(key, new Set());
  const clients = subscribers.get(key);
  clients.add(response);

  return () => {
    clients.delete(response);
    if (clients.size === 0) subscribers.delete(key);
  };
}

export function publishSubjectUpdate(subjectId, eventType = "subject.updated") {
  const clients = subscribers.get(Number(subjectId));
  if (!clients) return;
  const payload = `event: ${eventType}\ndata: ${JSON.stringify({
    subjectId: Number(subjectId),
    updatedAt: new Date().toISOString(),
  })}\n\n`;
  for (const response of clients) response.write(payload);
}
