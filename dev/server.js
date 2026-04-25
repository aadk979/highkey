const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3001;

// Serve static files from dev/public
app.use(express.static(path.join(__dirname, 'public')));

// Expose the generated-api-directory contents
// The index.json gives the list of all endpoints, and their file paths.
app.get('/api/docs/index', (req, res) => {
    const indexPath = path.join(__dirname, '../generated-api-directory/index.json');
    if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
    } else {
        res.status(404).json({ error: 'Index not found' });
    }
});

app.get('/api/docs/file', (req, res) => {
    const file = req.query.file;
    if (!file || !file.startsWith('generated-api-directory/')) {
        return res.status(400).json({ error: 'Invalid file path' });
    }
    const filePath = path.join(__dirname, '..', file);
    if (fs.existsSync(filePath)) {
        res.sendFile(filePath);
    } else {
        res.status(404).json({ error: 'File not found' });
    }
});

app.listen(PORT, () => {
    console.log(`API Docs Server running at http://localhost:${PORT}`);
});
