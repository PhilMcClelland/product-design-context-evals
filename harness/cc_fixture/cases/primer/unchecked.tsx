import { Button } from '@primer/react'
export const A = ({ v, rest }: { v: 'primary' | 'danger'; rest: object }) => <Button {...rest} variant={v} data-row="1">Save</Button>
