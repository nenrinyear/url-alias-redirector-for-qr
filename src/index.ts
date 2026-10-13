import { Hono } from 'hono';

const app = new Hono();

app.notFound((c) => c.text('Not Found', 404));

export default app;
