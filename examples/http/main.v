module main

import workers

struct Greeting {
	name string
}

fn handler(req workers.Request) workers.Response {
	match req.path {
		'/echo' {
			return workers.Response{ body: req.body }
		}
		'/json' {
			input := req.json[Greeting]() or { return workers.status(400, 'Invalid JSON') }
			return workers.json(Greeting{ name: 'Hello, ${input.name}!' })
		}
		'/empty' {
			return workers.status(204, '')
		}
		'/info' {
			mut res := workers.json({
				'method': req.method
				'url':    req.url
				'first':  req.param('tag')
				'tags':   req.query['tag'].join(',')
				'header': req.header('X-Request-ID')
				'stage':  workers.env('STAGE') or { 'unset' }
				'secret': if token := workers.env('TOKEN') {
					(token == req.header('X-Token')).str()
				} else {
					'unset'
				}
			})
			res.status = 201
			res.headers['x-worker'] = 'V'
			return res
		}
		else {
			return workers.status(404, 'Not found')
		}
	}
}

fn main() {
	workers.serve(handler)
}
