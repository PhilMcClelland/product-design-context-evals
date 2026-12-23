import { Button } from '@carbon/react'
export const A = ({ k, rest }: { k: 'primary' | 'ghost'; rest: object }) => <Button {...rest} kind={k} data-row="1">Save</Button>
