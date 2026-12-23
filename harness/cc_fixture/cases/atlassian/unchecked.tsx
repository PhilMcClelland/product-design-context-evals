import Button from '@atlaskit/button/new'
export const A = ({ a, rest }: { a: 'primary' | 'subtle'; rest: object }) => <Button {...rest} appearance={a} data-row="1">Save</Button>
