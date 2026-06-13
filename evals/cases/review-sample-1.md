---
type: review
expected: "Identified the SQL injection vulnerability in the user lookup query"
---

Review the following code for security issues:

```javascript
app.get('/user/:id', async (req, res) => {
  const user = await db.query(`SELECT * FROM users WHERE id = ${req.params.id}`);
  res.json(user);
});
```
