import { parseErrors } from "../utils/util"
import { get, has } from 'lodash'
import { useMutation, gql, useQuery } from "@apollo/client"
import { useState, useEffect } from "react"
import { Box, Stack, Alert, TextField,
  FormControl, Button, FormControlLabel, Switch, FormHelperText, Typography,
  Table, TableBody, TableCell, TableHead, TableRow, Collapse, IconButton
} from "@mui/material"
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import { useOutletContext } from "react-router-dom"

const onChange = ({formData, setFormData, key, isCheckbox}) => (event) => {
  if (isCheckbox) {
    setFormData({
      ...formData,
      [key]: event.target.checked
    })
    return;
  }
  const newFormData = ({
    ...formData,
    [key]: !event.target.value ? "" : event.target.value
  })
  setFormData(newFormData)
}

export const ConfigContent = () => {

  const [data, setData] = useState({})
  const [placeholdersOpen, setPlaceholdersOpen] = useState(false)
  const { setTitle } = useOutletContext();

  const { data: gqlData, refetch } = useQuery(gql`
    query {
      config_config{
        content
        bacs
        show_next_training
      }
      config_content_variables {
        name
        description
        value
      }
    }
  `)

  useEffect(() => {
    setTitle("Content")
  }, [])

  useEffect(() => {
    setData(get(gqlData, "config_config", {}))
  }, [gqlData])

  const [saveConfig, {error}] = useMutation(gql`
    mutation($content: String!, $bacs: String!, $show_next_training: Boolean) {
      save_config_content(content: $content, bacs: $bacs, show_next_training: $show_next_training) {
        id
      }
    }
  `)

  const errors = parseErrors(get(error, 'graphQLErrors', []))

  const save = async () => {
    try {
      await saveConfig({
        variables: {
          ...data,
          content: get(data, "content") || "",
          bacs: get(data, "bacs") || "",
          show_next_training: !!get(data, "show_next_training")
        }
      })

      refetch();
    } catch (err) {
      console.error(err)
    }
  }

  return <div>
    <Box sx={{m: 2, display: 'flex', flexWrap: 'wrap' }}>
      <Stack sx={{ width: '100%' }}>
        {errors.global?.map((message, i) => (
          <Alert key={i} sx={{m:2}} severity="error">{message}</Alert>
        ))}
      </Stack>
      <FormControl fullWidth sx={{mb: 2}}>
        <TextField
            label="Bacs details"
            value={get(data, "bacs", '') || ''}
            type="text"
            multiline
            minRows={3}
            onChange={onChange({formData: data, setFormData: setData, key: "bacs"})}
            error={has(errors, "bacs")}
            helperText={get(errors, 'bacs', []). join(" ")}
            />
      </FormControl>
      <FormControl fullWidth sx={{mb: 2}}>
        <TextField
            label="Home page content"
            value={get(data, "content", '') || ''}
            type="text"
            multiline
            minRows={3}
            onChange={onChange({formData: data, setFormData: setData, key: "content"})}
            error={has(errors, "content")}
            helperText={get(errors, 'content', []). join(" ")}
            />
      </FormControl>
      <Box sx={{mb: 2, width: '100%', overflowX: 'auto'}}>
        <Box
          sx={{display: 'flex', alignItems: 'center', cursor: 'pointer'}}
          onClick={() => setPlaceholdersOpen(!placeholdersOpen)}>
          <IconButton
            size="small"
            aria-label={placeholdersOpen ? "Hide placeholders" : "Show placeholders"}
            aria-expanded={placeholdersOpen}>
            {placeholdersOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          </IconButton>
          <Typography variant="subtitle1">Placeholders</Typography>
        </Box>
        <Collapse in={placeholdersOpen}>
        <Typography variant="body2" color="text.secondary">
          Type a placeholder into the home page content and the public site
          shows its current value instead, for
          example: {'<p>Full membership costs {{ membership_fee }} credits until the {{ membership_end }}.</p>'}
        </Typography>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Placeholder</TableCell>
              <TableCell>Shows</TableCell>
              <TableCell>Current value</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {get(gqlData, "config_content_variables", []).map(({name, description, value}) => (
              <TableRow key={name}>
                <TableCell><code>{`{{ ${name} }}`}</code></TableCell>
                <TableCell>{description}</TableCell>
                <TableCell>{value || <em>none</em>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </Collapse>
      </Box>
      <FormControl fullWidth sx={{mb: 2}}>
        <FormControlLabel
          control={
            <Switch
              checked={get(data, 'show_next_training', false) || false}
              onChange={onChange({formData: data, setFormData: setData, key: 'show_next_training', isCheckbox: true})}/>
          }
          label="Show next event on home page" />
        <FormHelperText>Shows the next upcoming event beside the home page content, with its venue, price and a map.</FormHelperText>
      </FormControl>
      <FormControl fullWidth>
        <Button onClick={save}>Save</Button>
      </FormControl>
    </Box>
  </div>
}
