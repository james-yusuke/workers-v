module main

import workers

fn counter(_ workers.Request) workers.Response {
	store := workers.storage()
	current := store.get('count') or {
		if err.code() != 404 {
			return workers.status(500, 'Read failed')
		}
		'0'
	}
	next := (current.int() + 1).str()
	store.put('count', next) or { return workers.status(500, 'Write failed') }
	return workers.text(next)
}

fn consume(msg workers.Message) ! {
	workers.kv('LOG').put('queue', '${msg.queue}:${msg.attempts}:${msg.body}')!
}

fn tick(event workers.ScheduledEvent) ! {
	workers.kv('LOG').put('cron', '${event.cron}:${event.scheduled_time}')!
}

fn echo(msg workers.SocketMessage) workers.SocketReply {
	if !msg.binary && msg.data == 'bye' {
		return workers.SocketReply{ close_code: 1000, data: 'bye' }
	}
	return workers.SocketReply{ data: if msg.binary { msg.data } else { 'V: ' + msg.data }, binary: msg.binary }
}

fn handler(req workers.Request) workers.Response {
	match req.path {
		'/counter' {
			obj := workers.durable('COUNTERS', req.param('id'))
			return obj.fetch(req.url) or { workers.status(502, 'Counter failed') }
		}
		'/queue', '/cron' {
			if req.path == '/queue' && req.method == 'POST' {
				workers.queue('JOBS').send(req.body) or { return workers.status(502, 'Queue failed') }
				return workers.status(202, 'Sent')
			}
			log := workers.kv('LOG').get(req.path[1..]) or { return workers.status(404, 'No events') }
			return workers.text(log)
		}
		'/ws' { return workers.websocket() }
		else { return workers.status(404, 'Not found') }
	}
}

fn main() {
	workers.serve(handler)
	workers.on_object(counter)
	workers.on_queue(consume)
	workers.on_scheduled(tick)
	workers.on_message(echo)
}
