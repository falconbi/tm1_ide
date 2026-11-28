'use strict'

// The change-set start route. Its read-only refusal is the important part; test
// the handler with a fake gate rather than searching server.js for the word.
function createStartSessionRoute({ gateReadOnly, startSession, assertNoOpenSession = () => null }) {
    return function startSessionRoute(req, res) {
        try {
            const { name, server } = req.body
            if (!name?.trim() || !server) return res.status(400).json({ error: 'name and server required' })
            if (!gateReadOnly(res, server)) return
            assertNoOpenSession(server, req.user)
            res.json(startSession(name.trim(), server, req.user))
        } catch (e) { res.status(e.status ?? 500).json({ error: e.message, openSession: e.openSession ?? null }) }
    }
}

module.exports = { createStartSessionRoute }
