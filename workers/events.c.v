module workers

fn C.wv_event(kind &u8, len int) int
fn C.wv_fail(msg &u8, len int)
fn C.wv_reply(binary int, close_code int, data &u8, len int)

fn event(kind string) bool {
	return C.wv_event(kind.str, kind.len) == 1
}

fn fail(msg string) {
	C.wv_fail(msg.str, msg.len)
}

pub struct ScheduledEvent {
pub:
	cron           string
	scheduled_time i64
}

pub fn on_scheduled(handler fn (ScheduledEvent) !) {
	if event('scheduled') {
		handler(ScheduledEvent{ cron: read('cron'), scheduled_time: read('time').i64() }) or {
			fail(err.msg())
		}
	}
}

pub struct Message {
pub:
	id       string
	queue    string
	attempts int
	body     string
}

pub fn on_queue(handler fn (Message) !) {
	if event('queue') {
		handler(Message{
			id:       read('id')
			queue:    read('queue')
			attempts: read('attempts').int()
			body:     read('body')
		}) or { fail(err.msg()) }
	}
}

pub struct Queue {
	binding string
}

pub fn queue(binding string) Queue {
	return Queue{ binding: binding }
}

pub fn (q Queue) send(body string) ! {
	call('queue.send', q.binding, '', body, '')!
}

pub fn on_object(handler fn (Request) Response) {
	if event('object') {
		respond(handler(request()))
	}
}

pub fn storage() Store {
	return Store{ kind: 'storage' }
}

pub struct DurableObject {
	binding string
	name    string
}

pub fn durable(binding string, name string) DurableObject {
	return DurableObject{ binding: binding, name: name }
}

pub fn (obj DurableObject) fetch(url string, options FetchOptions) !Response {
	return send_request('object', obj.binding, url, options, obj.name)
}

pub struct SocketMessage {
pub:
	data   string
	binary bool
	url    string
}

pub struct SocketReply {
pub:
	data       string
	binary     bool
	close_code int
}

pub fn websocket() Response {
	return Response{ status: 101 }
}

pub fn on_message(handler fn (SocketMessage) SocketReply) {
	if event('message') {
		res := handler(SocketMessage{
			data:   read('body')
			binary: read('binary') == '1'
			url:    read('url')
		})
		C.wv_reply(int(res.binary), res.close_code, res.data.str, res.data.len)
	}
}
