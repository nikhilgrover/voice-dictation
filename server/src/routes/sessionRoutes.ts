import { Router } from 'express';
import { sessionRepository } from '../repositories/sessionRepository.js';
import { transcriptRepository } from '../repositories/transcriptRepository.js';

export const sessionRoutes = Router();

// List all sessions
sessionRoutes.get('/', async (req, res) => {
  const sessions = await sessionRepository.listAll();
  res.json({ sessions });
});

// Get specific session with full transcript timeline
sessionRoutes.get('/:id', async (req, res) => {
  const session = await sessionRepository.getById(req.params.id);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }
  res.json({ session });
});

// Export session as Markdown or Plain Text
sessionRoutes.get('/:id/export', async (req, res) => {
  const session = await sessionRepository.getById(req.params.id);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }

  const format = (req.query.format as string)?.toLowerCase() || 'markdown';

  if (format === 'txt' || format === 'text') {
    const text = await transcriptRepository.formatAsPlainText(session.id);
    res.setHeader('Content-Type', 'text/plain');
    res.setHeader('Content-Disposition', `attachment; filename="${session.title.replace(/[^a-z0-9_-]/gi, '_')}.txt"`);
    return res.send(text);
  }

  const md = await transcriptRepository.formatAsMarkdown(session.id, session.title, session.createdAt);
  res.setHeader('Content-Type', 'text/markdown');
  res.setHeader('Content-Disposition', `attachment; filename="${session.title.replace(/[^a-z0-9_-]/gi, '_')}.md"`);
  return res.send(md);
});

// Update title
sessionRoutes.patch('/:id', async (req, res) => {
  const { title } = req.body;
  if (!title || !title.trim()) {
    return res.status(400).json({ error: 'Title cannot be empty' });
  }
  await sessionRepository.updateTitle(req.params.id, title.trim());
  res.json({ success: true });
});

// Delete session
sessionRoutes.delete('/:id', async (req, res) => {
  await sessionRepository.deleteSession(req.params.id);
  res.json({ success: true });
});
